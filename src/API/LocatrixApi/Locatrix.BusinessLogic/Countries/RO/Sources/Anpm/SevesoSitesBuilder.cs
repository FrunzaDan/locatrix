using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>
/// <c>ro-seveso-sites</c>: the sites under the EU's Seveso directive (2012/18/EU) per county. ANPM's list gives a street but no town;
/// the county is in the site's code (RO/GJ/006). The list is of the whole country, so a county without a site has 0.
/// </summary>
public sealed partial class SevesoSitesBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string PackageName = "amplasamente-seveso";
    public const string SitesId = "seveso_sites";

    public static IndicatorDefinition Indicator { get; } = new(SitesId, "Sites with dangerous substances (Seveso)",
        "How many sites in the county keep so much of a dangerous substance that the EU's rules on major accidents (the Seveso directive) apply to them: fuel and gas depots, chemical plants, explosives stores and others. The number says nothing about how safe a site is.",
        "units", Aggregation.Sum, 0, [GeoLevels.Country], Direction: IndicatorDirection.LowerIsBetter);

    public string DatasetId => "ro-seveso-sites";

    public IReadOnlyCollection<string> IndicatorIds => [SitesId];

    public DatasetChecks Checks => new(DatasetId, [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [SitesId], null, IssueSeverity.Error)],
        [new RangeCheck([SitesId], 0, 60, [GeoLevels.Nuts3], IssueSeverity.Warning)], [new CoverageCheck(GeoLevels.Nuts3, 42, [SitesId], null, IssueSeverity.Error)], [],
        new Dictionary<string, int>(StringComparer.Ordinal) { [SitesId] = 0 });

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var package = await new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.OrderByDescending(r => r.Name, StringComparer.Ordinal).FirstOrDefault() ?? throw new InvalidDataException($"{PackageName} has no file.");
        var file = await context.Raw.GetAsync("data-gov-ro", resource.Url, ct);
        var (year, observations, items) = Read(XlsReader.ReadSheets(file.ReadAllBytes())[0].Rows, context);
        var draft = new DatasetDraft(
            DatasetId,
            "Sites with dangerous substances per county (Seveso)",
            "Sites under the EU's rules on major accidents with dangerous substances (Directive 2012/18/EU), counted in every county, from the list of the National Environmental Protection Agency (ANPM).",
            Categories.Hazards, ["Seveso", "dangerous substances", "industry", "accidents", "county"],
            [SourceRegistry.AnpmSeveso.Id], TemporalResolution.Snapshot, "When ANPM publishes a new list",
            [Indicator], [resource.Url], file.RetrievedAt, package.MetadataModified is { Length: >= 10 } m ? m[..10] : null,
            [
                "ANPM's list gives each site a street, but no town. The county is read from the site's code, so there are no values for towns and communes.",
                "A site is on the list for the amount of dangerous substances it can hold, not for an accident.",
                "The names are those of the list; some companies have changed theirs since.",
                $"The list is for {year}. A county with 0 has no site on it.",
            ]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>The sites per county and the country, with their names. Public for tests.</summary>
    public static (string Year, List<Observation> Observations, List<ItemEntry> Items) Read(IReadOnlyList<string[]> rows, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        var table = AnpmTable.Of(rows, "Cod Seveso", PackageName);
        var years = table.Rows.Select(r => r["An raportare"]).Distinct(StringComparer.Ordinal).ToList();
        if (years is not [{ Length: 4 } year])
        {
            throw new InvalidDataException($"{PackageName}: expected one reporting year, found {string.Join(", ", years)}.");
        }

        var byCounty = context.Geography.AtLevel(GeoLevels.Nuts3).ToDictionary(c => c.Id, _ => new List<CountedItem>(), StringComparer.Ordinal);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var country = 0;
        foreach (var row in table.Rows)
        {
            context.RowsRead++;
            var code = row["Cod Seveso"];
            if (!seen.Add(code))
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"The site {code} is on the list twice; counted once.", year);
                continue;
            }

            country++;
            var name = Code().Match(code) is { Success: true } match ? CountyLetters.NameOf(match.Groups["county"].Value) : null;
            if (name is null || CountySeries.MatchCounty(context, name, year) is not { } county)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"The code '{code}' of a site names no county; it counts for the country only.", year);
                continue;
            }

            var fields = new Dictionary<string, string>(StringComparer.Ordinal);
            if (row["Activitate"].Length > 0)
            {
                fields[ItemFields.Kind] = row["Activitate"];
            }

            byCounty[county].Add(new CountedItem(row["Nume obiectiv"], fields, Ref: code));
        }

        List<Observation> observations = [.. byCounty.OrderBy(c => c.Key, StringComparer.Ordinal).Select(c => new Observation(SitesId, c.Key, year, c.Value.Count))];
        observations.Add(new Observation(SitesId, context.Geography.CountryCode, year, country));
        context.Issues.Info("value.totals", string.Create(CultureInfo.InvariantCulture, $"{country} sites in {byCounty.Count(c => c.Value.Count > 0)} counties."), year);
        return (year, observations, [.. byCounty.Where(c => c.Value.Count > 0).OrderBy(c => c.Key, StringComparer.Ordinal).Select(c => new ItemEntry(SitesId, c.Key, year, c.Value))]);
    }

    [GeneratedRegex(@"^RO/(?<county>[A-Z]{1,2})/\d+$", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture)]
    private static partial Regex Code();
}
