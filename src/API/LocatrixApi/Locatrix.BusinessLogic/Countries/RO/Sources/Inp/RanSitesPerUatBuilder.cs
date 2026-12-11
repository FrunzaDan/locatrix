using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>
/// Archaeological sites of the National Archaeological Repertory (RAN) per municipality (UAT), counted from the SIRUTA
/// code every record of the EDM XML carries (all of them, with or without a position; see <see cref="RanSitesOverlayBuilder"/>
/// for the file, its licence and what is never read). A site's code is one record: a site counted in one UAT only. Codes that
/// match no UAT are reported with their counts. County and national values are sums of the UAT counts.
/// </summary>
public sealed class RanSitesPerUatBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public static readonly IndicatorDefinition Sites = new(
        "ran_sites", "Archaeological sites in the national repertory (RAN)",
        "Archaeological sites with a record in the National Archaeological Repertory (RAN) of the National Heritage Institute whose locality lies in the municipality (UAT), by the SIRUTA code of the record. Counts what the repertory lists, not every site there is, and depends on how far each area has been surveyed.",
        "sites", Aggregation.Sum, 0, InpCounts.DerivedLevels);

    public string DatasetId => "ro-ran-sites-uat";

    public IReadOnlyCollection<string> IndicatorIds => [Sites.Id];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var (package, resource, date, file, sites) = await RanSitesOverlayBuilder.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = sites.Count;
        var placedSites = Place(sites, context, resource.Url);
        var perUat = placedSites.ToDictionary(p => p.Key, p => p.Value.Count, StringComparer.Ordinal);
        var observations = InpCounts.Observations(Sites.Id, InpCounts.YearOf(date)!, perUat, context.Geography, context.Issues);
        var placed = perUat.Values.Sum();
        var period = InpCounts.YearOf(date)!;
        var items = placedSites
            .Select(p => new ItemEntry(Sites.Id, p.Key, period, [.. p.Value.Select(Item)]))
            .ToList();
        var source = SourceRegistry.ById(RanSitesOverlayBuilder.SourceId);
        var draft = new DatasetDraft(
            DatasetId,
            "Archaeological sites in the national repertory (RAN), per municipality (UAT)",
            "Archaeological sites listed in the National Archaeological Repertory of the National Heritage Institute, counted per municipality, town and commune from the SIRUTA code of each record, with county and national totals computed by Locatrix.",
            Categories.Heritage, ["archaeology", "heritage", "sites", "uat"],
            [RanSitesOverlayBuilder.SourceId, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "When the repertory is republished (the XML dated 2025-10-14 is the latest)",
            [Sites],
            [resource.Url], file.RetrievedAt, package.MetadataModified,
            [
                "From the Europeana EDM XML of the repertory published by the National Heritage Institute on data.gov.ro (package repertoriul-arheologic-national). How many records it holds and how many were placed is in the build report.",
                "Each record is one site by its RAN code. A site is counted in the municipality of the SIRUTA code of its record, whether or not the repertory gives it a position; the positions are in the layer of archaeological sites with coordinates.",
                "Records without a SIRUTA code, or with a code that is no UAT's locality, are not counted anywhere, and are reported in the build report.",
                "Each count lists its sites as the repertory names them, with the type of site, its period or culture and its locality, and the link to the site's RAN record; the repertory's descriptions, discoverers and contributors are not published.",
                "A value of 0 means the repertory lists no site there, which is not proof that there is none; such values carry the flag 'unlisted' (none listed in the INP register) and are left out of map colour classes and ranks.",
                "County and national values are sums of the UAT counts (derived by Locatrix), so they leave out the records no UAT was found for.",
                "The repertory's file states the licence CC BY-SA 4.0 on every record (the data.gov.ro package says OGL-ROU-1.0); this dataset is published under CC BY-SA 4.0.",
            ],
            FlagLabels: new Dictionary<string, string> { [InpCounts.NoneListedFlag] = InpCounts.NoneListedLabel },
            Licence: source.Licence,
            CoverageGapFlags: [InpCounts.NoneListedFlag]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>A site as the list behind a count shows it (ADR-0083): name, type, period, locality, link to its RAN record; the RAN code is the reference.</summary>
    public static CountedItem Item(RanSite site)
    {
        ArgumentNullException.ThrowIfNull(site);
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        if (site.Types is { Length: > 0 } types)
        {
            fields[ItemFields.Kind] = types;
        }

        if (site.Periods is { Length: > 0 } periods)
        {
            fields[ItemFields.Period] = periods;
        }

        if (site.Locality is { Length: > 0 } locality)
        {
            fields[ItemFields.Locality] = locality;
        }

        var url = site.Link is { } link && Uri.TryCreate(link, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https"
            ? link
            : RanSitesOverlayBuilder.LinkBase + Uri.EscapeDataString(site.Code);
        return new CountedItem(site.Name, fields.Count > 0 ? fields : null, url, site.Code);
    }

    /// <summary>Groups the sites per UAT id through the SIRUTA code of the record; what has none, or an unknown one, is reported. Public for tests.</summary>
    public static Dictionary<string, List<RanSite>> Place(IReadOnlyList<RanSite> sites, BuildContext context, string? url = null)
    {
        ArgumentNullException.ThrowIfNull(sites);
        ArgumentNullException.ThrowIfNull(context);
        var counts = new Dictionary<string, List<RanSite>>(StringComparer.Ordinal);
        var noCode = 0;
        var unknown = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var site in sites)
        {
            if (site.Siruta is not { Length: > 0 } code)
            {
                noCode++;
            }
            else if (context.Geography.MunicipalityOf(code) is { } uat)
            {
                if (!counts.TryGetValue(uat.Id, out var list))
                {
                    counts[uat.Id] = list = [];
                }

                list.Add(site);
            }
            else
            {
                unknown[code] = unknown.GetValueOrDefault(code) + 1;
            }
        }

        if (noCode > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"{InpCounts.Count(noCode)} of {InpCounts.Count(sites.Count)} records have no SIRUTA code and are not counted.", url);
        }

        if (unknown.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched,
                $"{InpCounts.Count(unknown.Values.Sum())} records have {unknown.Count} SIRUTA codes that match no UAT of the SIRUTA edition and are not counted: {string.Join(", ", unknown.OrderByDescending(u => u.Value).ThenBy(u => u.Key, StringComparer.Ordinal).Take(15).Select(u => $"{u.Key} ({u.Value})"))}.", url);
        }

        context.Issues.Info("ran.summary", $"{sites.Count} records, {counts.Values.Sum(l => l.Count)} placed in {counts.Count} UATs, {noCode} without a SIRUTA code, {unknown.Values.Sum()} with an unknown one.", url);
        return counts;
    }
}
