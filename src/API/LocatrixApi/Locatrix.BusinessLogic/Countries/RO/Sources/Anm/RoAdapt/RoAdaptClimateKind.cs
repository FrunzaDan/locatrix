using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm.RoAdapt;

/// <summary>
/// One RO-ADAPT parameter (ADR-0041, ADR-0060): its code, the dataset's and indicators' names, unit, decimals and the
/// two percentile columns that bound the models' median. <paramref name="Name"/>, <paramref name="Definition"/> and the
/// band labels are building blocks the builder joins into the indicators' texts, whose Romanian is in
/// <c>Localisation/ro/climate.json</c>; <paramref name="Title"/>, <paramref name="Description"/> and
/// <paramref name="BandLabel"/> are published as written, so they carry their Romanian here.
/// </summary>
/// <param name="Code">RO-ADAPT's parameter code, as in its file names (such as "txge35").</param>
/// <param name="Slug">The dataset id's last part (<c>ro-roadapt-{slug}</c>), words joined by '-'.</param>
/// <param name="Name">The parameter's name, the start of every indicator name.</param>
/// <param name="Definition">What the parameter is, the start of every indicator description.</param>
public sealed record RoAdaptSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string Code,
    string Slug,
    string Name,
    string Definition,
    string Unit,
    int Decimals,
    RoAdaptEdgeSpecFile Low,
    RoAdaptEdgeSpecFile High,
    LocalisedText BandLabel,
    string? Direction = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>One edge of the models' band: the source's percentile column and its name in words ("25th percentile of the models").</summary>
public sealed record RoAdaptEdgeSpecFile(string Column, string Label);

/// <summary>The spec kind <c>roadapt-climate</c> (ADR-0060): one <see cref="RoAdaptClimateBuilder"/> per file.</summary>
public sealed class RoAdaptClimateKind : SpecKind<RoAdaptSpecFile, RoAdaptParameter>
{
    public override string Kind => "roadapt-climate";

    protected override SpecFileResult Read(RoAdaptSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(!string.IsNullOrWhiteSpace(file.Code), "'code' is empty.");
        check.That(DatasetSpecLoader.DatasetIdRegex().IsMatch(file.Slug) && file.Id == $"ro-roadapt-{file.Slug}", $"'slug' '{file.Slug}' must be the id without \"ro-roadapt-\".");
        check.That(!string.IsNullOrWhiteSpace(file.Name) && !string.IsNullOrWhiteSpace(file.Definition) && !string.IsNullOrWhiteSpace(file.Unit), "'name', 'definition' and 'unit' are needed.");
        check.That(file.Direction is null || DatasetSpecLoader.KnownDirections.Contains(file.Direction), $"unknown direction '{file.Direction}'; known: {string.Join(", ", DatasetSpecLoader.KnownDirections)} (or none).");
        check.That(file.Decimals is >= 0 and <= 6, "'decimals' must be 0–6.");
        check.That(!string.IsNullOrWhiteSpace(file.Low.Column) && !string.IsNullOrWhiteSpace(file.High.Column) && file.Low.Column != file.High.Column,
            "'low' and 'high' need two different percentile columns.");
        check.That(!string.IsNullOrWhiteSpace(file.Low.Label) && !string.IsNullOrWhiteSpace(file.High.Label), "'low' and 'high' need a label.");
        var parameter = new RoAdaptParameter(
            file.Code, file.Slug, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Name, file.Definition,
            file.Unit, file.Decimals, file.Low.Column, file.High.Column, check.Text(file.BandLabel, "bandLabel"), file.Low.Label, file.High.Label,
            file.Category, file.Tags, file.Direction);
        return new SpecFileResult(file.Id, file.Category, parameter, []);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<RoAdaptParameter> specs)
    {
        foreach (var parameter in specs)
        {
            services.AddSingleton<IDatasetBuilder>(new RoAdaptClimateBuilder(parameter));
        }
    }
}
