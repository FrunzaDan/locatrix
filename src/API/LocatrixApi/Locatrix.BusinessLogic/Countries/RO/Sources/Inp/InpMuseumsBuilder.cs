using System.Xml.Linq;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>One museum record of the guide: its identifier and the "sediu" (seat) address text. The name is never read.</summary>
public sealed record InpMuseum(string Id, string? Address);

/// <summary>
/// An address of the guide split into what finds its municipality: the commune ("com. X"), the locality (the part before
/// the county) and the county ("jud. X"), as the text writes them.
/// </summary>
public sealed record MuseumAddress(string? Commune, string? Locality, string? County, bool Sector);

/// <summary>
/// Museums per municipality (UAT) from the National Heritage Institute's museum guide ("Ghidul muzeelor din România") on
/// data.gov.ro, package <c>ghidul-muzeelor-din-romania</c>: the Europeana EDM XML of 2025-10-18 (1,117 records). The XML
/// has no coordinates and no SIRUTA code, only the seat as text ("Strada X nr. 1, Sibiel, com. Săliște, jud. Sibiu, CP
/// 557234"): the UAT is found through the geography's names, by commune then locality within the county; what cannot be
/// found is reported, not guessed. No geocoding. Only the address is read; museum names and descriptions are not published.
/// </summary>
public sealed class InpMuseumsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Organisation = "institutul-national-al-patrimoniului";
    public const string Package = "ghidul-muzeelor-din-romania";

    public static readonly IndicatorDefinition Museums = new(
        "museums_listed", "Museums in the INP museum guide",
        "Museums with a record in the National Heritage Institute's museum guide whose seat address is in the municipality (UAT): one record is one museum, as the guide lists it (a museum with branches elsewhere has a record per seat the guide lists). Counts what the guide lists, not every museum there is.",
        "museums", Aggregation.Sum, 0, InpCounts.DerivedLevels);

    private static readonly XNamespace Rdf = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static readonly XNamespace Edm = "http://www.europeana.eu/schemas/edm/";
    private static readonly XNamespace Skos = "http://www.w3.org/2004/02/skos/core#";

    public string DatasetId => "ro-inp-museums";

    public IReadOnlyCollection<string> IndicatorIds => [Museums.Id];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, SourceRegistry.CkanOglRou10, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"{Package} is under '{package.LicenseId ?? "no licence"}', not OGL-ROU-1.0; not read.");
        }

        var resource = package.Resources
            .Where(r => string.Equals(r.Format, "XML", StringComparison.OrdinalIgnoreCase) && InpCounts.DateOf(r.Name ?? r.Url) is not null)
            .OrderByDescending(r => InpCounts.DateOf(r.Name ?? r.Url), StringComparer.Ordinal)
            .FirstOrDefault() ?? throw new InvalidDataException($"{Package} has no dated XML resource.");
        var date = InpCounts.DateOf(resource.Name ?? resource.Url)!;
        var period = InpCounts.YearOf(date)!;
        context.Issues.Info("source.edition", $"Using {resource.Name} ({date}).", resource.Url);
        var file = await context.Raw.GetAsync(SourceRegistry.InpMuseums.Id, resource.Url, ct);
        var museums = Parse(file.ReadAllBytes());
        context.RowsRead = museums.Count;

        var perUat = Place(museums, context, date);
        var observations = InpCounts.Observations(Museums.Id, period, perUat, context.Geography, context.Issues);
        var placed = perUat.Values.Sum();

        var draft = new DatasetDraft(
            DatasetId,
            "Museums in the INP museum guide, per municipality (UAT)",
            "Museums with a record in the National Heritage Institute's museum guide, counted per municipality, town and commune from the seat address in the guide, with county and national totals computed by Locatrix.",
            Categories.Heritage, ["museums", "heritage", "culture", "uat"],
            [SourceRegistry.InpMuseums.Id, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "When the guide is republished (the XML dated 2025-10-18 is the latest)",
            [Museums],
            [resource.Url], file.RetrievedAt, package.MetadataModified,
            [
                $"data.gov.ro package {Package}, file {resource.Name} ({date}): {InpCounts.Count(museums.Count)} records, {InpCounts.Count(placed)} placed in a UAT.",
                "A museum is placed in a UAT from the seat address in the guide: the commune named after \"com.\", else the locality before the county, matched by name within the county (Bucharest's sectors count for Bucharest). The guide has no coordinates and no SIRUTA code and Locatrix does not geocode; records whose address matches no UAT are not counted anywhere, and are listed in the build report.",
                "A value of 0 means the guide lists no museum there, which is not proof that there is none; such values carry the flag 'unlisted' (none listed in the INP register) and are left out of map colour classes and ranks.",
                "County and national values are sums of the UAT counts (derived by Locatrix), so they leave out the records no UAT was found for.",
                "Museum names, descriptions and contact details in the guide are not published.",
            ],
            FlagLabels: new Dictionary<string, string> { [InpCounts.NoneListedFlag] = InpCounts.NoneListedLabel },
            CoverageGapFlags: [InpCounts.NoneListedFlag]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The records of the EDM XML: one <c>edm:Agent</c> each, with its "sediu: …" note. Public for tests.</summary>
    public static IReadOnlyList<InpMuseum> Parse(byte[] xml)
    {
        using var stream = new MemoryStream(xml);
        var doc = XDocument.Load(stream);
        var museums = new List<InpMuseum>();
        foreach (var agent in doc.Root!.Elements(Edm + "Agent"))
        {
            var id = (string?)agent.Attribute(Rdf + "about") ?? "";
            var seat = agent.Elements(Skos + "note")
                .Select(n => Collapse(n.Value))
                .FirstOrDefault(t => t.StartsWith("sediu:", StringComparison.Ordinal));
            museums.Add(new InpMuseum(id, seat is null ? null : seat["sediu:".Length..].Trim()));
        }

        return museums;
    }

    /// <summary>
    /// Splits "Strada Bisericii nr. 329, Sibiel, com. Săliște, jud. Sibiu, CP 557234" into commune, locality and county.
    /// The locality is the last part before the county that is not the commune; "sector N" marks a Bucharest sector. Public for tests.
    /// </summary>
    public static MuseumAddress ParseAddress(string address)
    {
        var parts = Collapse(address).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Where(p => !p.StartsWith("CP ", StringComparison.Ordinal) && p != "CP")
            .ToList();
        var countyAt = parts.FindIndex(p => p.StartsWith("jud.", StringComparison.Ordinal));
        var county = countyAt >= 0 ? parts[countyAt]["jud.".Length..].Trim() : null;
        var before = countyAt >= 0 ? parts.Take(countyAt).ToList() : parts;
        var commune = before.Where(p => p.StartsWith("com.", StringComparison.Ordinal)).Select(p => p["com.".Length..].Trim()).FirstOrDefault();
        var rest = before.Where(p => !p.StartsWith("com.", StringComparison.Ordinal)).ToList();
        var locality = rest.Count > 0 ? rest[^1] : null;
        var sector = locality is not null && NameNormalizer.Key(locality).StartsWith("SECTOR ", StringComparison.Ordinal);
        return new MuseumAddress(commune is { Length: > 0 } ? commune : null, locality is { Length: > 0 } ? locality : null, county is { Length: > 0 } ? county : null, sector);
    }

    /// <summary>
    /// Counts the museums per UAT id. A record whose address names no county, or no UAT of that county, is reported.
    /// A commune that is not a UAT of the county but a locality that is (a typing slip in the guide) is read as that
    /// locality, reported as information.
    /// </summary>
    public static Dictionary<string, int> Place(IReadOnlyList<InpMuseum> museums, BuildContext context, string period)
    {
        var counts = new Dictionary<string, int>(StringComparer.Ordinal);
        var unmatched = new List<string>();
        var viaLocality = new List<string>();
        var duplicates = museums.Where(m => m.Id.Length > 0).GroupBy(m => m.Id, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            context.Issues.Warning(IssueCodes.DuplicateObservation, $"{duplicates.Count} record identifiers occur more than once in the guide ({string.Join(", ", duplicates.Take(10))}); every record is counted.", period);
        }

        foreach (var museum in museums)
        {
            if (museum.Address is null)
            {
                unmatched.Add($"{museum.Id}: no seat address");
                continue;
            }

            var address = ParseAddress(museum.Address);
            if (address.County is null || context.Geography.Matcher.MatchName(GeoLevels.Nuts3, address.County) is not { Entity: { } county })
            {
                unmatched.Add($"{museum.Id}: county '{address.County}' not found in '{museum.Address}'");
                continue;
            }

            GeoEntity? uat = null;
            if (address.Sector)
            {
                uat = Find(context, county.Name, county.Id);
            }
            else
            {
                uat = address.Commune is null ? null : Find(context, address.Commune, county.Id);
                if (uat is null && address.Locality is not null)
                {
                    uat = Find(context, address.Locality, county.Id);
                    if (uat is not null && address.Commune is not null)
                    {
                        viaLocality.Add($"{museum.Id}: '{address.Commune}' is no UAT of {county.Name}, read as '{address.Locality}'");
                    }
                }
            }

            if (uat is null)
            {
                unmatched.Add($"{museum.Id}: no UAT of {county.Name} named '{address.Commune ?? address.Locality}' ('{museum.Address}')");
                continue;
            }

            counts[uat.Id] = counts.GetValueOrDefault(uat.Id) + 1;
        }

        if (viaLocality.Count > 0)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{viaLocality.Count} addresses name a commune that is no UAT of the county, so their locality was used: {string.Join("; ", viaLocality)}.", period);
        }

        if (unmatched.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"{unmatched.Count} museum records match no UAT and are not counted: {string.Join("; ", unmatched)}.", period);
        }

        context.Issues.Info("museums.summary", $"{museums.Count} records, {counts.Values.Sum()} placed in {counts.Count} UATs, {unmatched.Count} unmatched.", period);
        return counts;
    }

    private static GeoEntity? Find(BuildContext context, string name, string countyId) =>
        context.Geography.Matcher.MatchName(GeoLevels.Lau, name, countyId) is { Entity: { } e } ? e : null;

    private static string Collapse(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
