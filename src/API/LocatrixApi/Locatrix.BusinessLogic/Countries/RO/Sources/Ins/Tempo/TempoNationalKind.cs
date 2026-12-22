using System.Globalization;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// The <c>tempo-national</c> spec files: INS TEMPO matrices without a place dimension, read into a
/// <see cref="TempoNationalSpec"/> and built by one <see cref="TempoNationalBuilder"/> per file. Every indicator names its
/// option of each dimension (<c>at</c>) and may carry its own series breaks.
/// </summary>
public sealed class TempoNationalKind : SpecKind<TempoNationalSpecFile, TempoNationalSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "tempo-national";

    public override string Kind => Name;

    protected override SpecFileResult Read(TempoNationalSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(file.Indicators.Count > 0, "'indicators' is empty.");
        check.Unique(file.Indicators.Select(i => i.Id), "indicator id");
        var breakLabels = new Dictionary<string, LocalisedText>(StringComparer.Ordinal);
        foreach (var i in file.Indicators)
        {
            check.That(TempoMatrixRegex().IsMatch(i.Matrix), $"'{i.Matrix}' is not a TEMPO matrix code (such as TRN135A).");
            check.That(i.At.Count > 0, $"indicator {i.Id}: 'at' is empty.");
            check.That(i.At.All(kv => !string.IsNullOrWhiteSpace(kv.Key) && !string.IsNullOrWhiteSpace(kv.Value)), $"indicator {i.Id}: an 'at' entry needs a dimension label and an option label.");
            check.Unique(i.At.Keys.Select(NameNormalizer.Key), $"indicator {i.Id}: 'at' dimension");
            check.That(i.SeriesBreaks is null || i.SeriesBreaks.Count > 0, $"indicator {i.Id}: 'seriesBreaks' is empty.");
            check.Unique((i.SeriesBreaks ?? []).Select(b => b.Year.ToString(CultureInfo.InvariantCulture)), $"indicator {i.Id}: 'seriesBreaks' year");
            foreach (var b in i.SeriesBreaks ?? [])
            {
                check.That(b.Year is > 1900 and <= 2100, $"indicator {i.Id}: 'seriesBreaks' year {b.Year} is not a plausible year.");
                check.That(CodeRegex().IsMatch(b.Code), $"'seriesBreaks' code '{b.Code}' must be lower_snake_case.");
                check.That(!breakLabels.TryGetValue(b.Code, out var label) || label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal).SequenceEqual(b.Label.ByLanguage.OrderBy(kv => kv.Key, StringComparer.Ordinal)),
                    $"'seriesBreaks' code '{b.Code}' has two labels; one flag code has one label.");
                breakLabels[b.Code] = b.Label;
            }
        }

        var spec = new TempoNationalSpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags,
            [
                .. file.Indicators.Select(i => new TempoNationalIndicator(i.Matrix, i.At,
                    check.Indicator(i.Id, i.Name, i.Description, i.Unit, i.Aggregation, i.Decimals, null, i.Direction) with { Kind = check.IndicatorKindOf(i.Id, i.Kind, i.Scenario), Scenario = i.Scenario, Sensitivity = check.SensitivityOf(i.Id, i.Sensitivity, i.Direction), MoneyBasis = check.MoneyBasisOf(i.Id, i.MoneyBasis), Concept = check.ConceptOf(i.Id, i.Concept), Reference = check.ReferenceOf(i.Id, i.Reference), Table = TempoClient.Table(i.Matrix), Listing = check.ListingOf(i.Id, i.Aggregation, i.MoneyBasis, i.Listing) },
                    i.SeriesBreaks?.Select(b => new SeriesBreak(b.Year, b.Code, check.Text(b.Label, $"indicator {i.Id} seriesBreaks {b.Year} label"))).ToList())),
            ],
            [.. file.Notes.Select((n, index) => check.Text(n, $"notes[{index}]"))]);
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Indicators.Select(i => i.Definition)], file.Checks);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<TempoNationalSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new TempoNationalBuilder(sp.GetRequiredService<TempoClient>(), spec));
        }
    }
}

/// <summary>A dataset of yearly values for the whole country, from INS TEMPO matrices without a place dimension.</summary>
public sealed record TempoNationalSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoNationalIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <param name="At">
/// Dimension label → option label, for every dimension besides the periods; one with a single option may be left out.
/// </param>
/// <param name="SeriesBreaks">Breaks INS states in words for this indicator (one code, one label across the file).</param>
public sealed record TempoNationalIndicatorSpecFile(
    string Matrix,
    IReadOnlyDictionary<string, string> At,
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    string Aggregation,
    int Decimals,
    string? Direction = null,
    string? Kind = null,
    string? Scenario = null,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null,
    IndicatorListingSpecFile? Listing = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null);
