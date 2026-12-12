using System.Xml.Linq;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>
/// One museum record of the guide: its identifier, the "sediu" (seat) address text and, for the list of which museums a
/// count holds (ADR-0083), its name (an institution's), general profile, the body it reports to and its website.
/// Descriptions and contact details are never read.
/// </summary>
public sealed record InpMuseum(string Id, string? Address, string? Name = null, string? Profile = null, string? ReportsTo = null, string? Website = null);

/// <summary>
/// An address of the guide split into what finds its municipality: the commune ("com. X"), the locality (the part before
/// the county) and the county ("jud. X"), as the text writes them.
/// </summary>
public sealed record MuseumAddress(string? Commune, string? Locality, string? County, bool Sector);

/// <summary>
/// Museums per municipality (UAT) from the National Heritage Institute's museum guide ("Ghidul muzeelor din România") on
/// data.gov.ro, package <c>ghidul-muzeelor-din-romania</c>: the Europeana EDM XML of 2025-10-18 (1,117 records). The XML
/// has no coordinates and no SIRUTA code, only the seat as text ("Strada X nr. 1, Sibiel, com. Săliște, jud. Sibiu, CP
/// 557234"): the UAT is found through the shared matcher (<see cref="UatNameMatcher.Resolve"/>, ADR-0046) with SIRUTA's
/// localities, by commune then locality within the county; what cannot be found is reported, not guessed. No geocoding. Only the address is read; museum names and descriptions are not published.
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

        // SIRUTA's localities, so a village or a town's locality named in the seat is rolled up to its UAT (ADR-0046).
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var placedMuseums = Place(museums, context, date, localities);
        var perUat = placedMuseums.ToDictionary(p => p.Key, p => p.Value.Count, StringComparer.Ordinal);
        var observations = InpCounts.Observations(Museums.Id, period, perUat, context.Geography, context.Issues);
        var placed = perUat.Values.Sum();
        var items = placedMuseums
            .Select(p => new ItemEntry(Museums.Id, p.Key, period, [.. p.Value.Select(Item)]))
            .ToList();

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
                "Each count lists its museums as the guide names them, with the guide's general profile, the body each reports to, its seat address and website; descriptions and contact details are not published.",
            ],
            FlagLabels: new Dictionary<string, string> { [InpCounts.NoneListedFlag] = InpCounts.NoneListedLabel },
            CoverageGapFlags: [InpCounts.NoneListedFlag]);

        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>A museum as the list behind a count shows it (ADR-0083): name, profile, the body it reports to, address, website.</summary>
    public static CountedItem Item(InpMuseum museum)
    {
        ArgumentNullException.ThrowIfNull(museum);
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        if (museum.Profile is { } profile)
        {
            fields[ItemFields.Kind] = profile;
        }

        if (museum.ReportsTo is { } reportsTo)
        {
            fields[ItemFields.Operator] = reportsTo;
        }

        if (museum.Address is { } address)
        {
            fields[ItemFields.Address] = address;
        }

        if (museum.Website is { } website)
        {
            fields[ItemFields.Website] = website;
        }

        var hash = museum.Id.LastIndexOf('#');
        return new CountedItem(museum.Name, fields.Count > 0 ? fields : null, Ref: hash >= 0 ? museum.Id[(hash + 1)..] : null);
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
            var notes = agent.Elements(Skos + "note").Select(n => Collapse(n.Value)).ToList();
            var related = agent.Elements(Edm + "isRelatedTo").Select(n => Collapse(n.Value)).ToList();
            var name = agent.Elements(Skos + "prefLabel").Select(n => Collapse(n.Value)).FirstOrDefault(n => n.Length > 0);
            museums.Add(new InpMuseum(
                id, After(notes, "sediu:"), name, After(notes, "profil general:"), After(related, "subordonare:"), After(related, "url:")));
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
    /// The museums per UAT id, through the shared matcher (<see cref="UatNameMatcher.Resolve"/>) with
    /// <paramref name="localities"/>: a UAT's name in an old spelling, a village or a town's locality (rolled up to its
    /// UAT) are matched and reported as information. A record whose address names no county, or no UAT of that county, is
    /// reported. A commune that is not a UAT of the county but a locality that is (a typing slip in the guide) is read as
    /// that locality, reported as information. Without <paramref name="localities"/> villages are not tried.
    /// </summary>
    public static Dictionary<string, List<InpMuseum>> Place(IReadOnlyList<InpMuseum> museums, BuildContext context, string period, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(museums);
        ArgumentNullException.ThrowIfNull(context);
        var placed = new Dictionary<string, List<InpMuseum>>(StringComparer.Ordinal);
        var unmatched = new List<string>();
        var viaLocality = new List<string>();
        var fuzzy = new List<string>();
        var tally = new UatMatchTally();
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

            UatMatch? match;
            if (address.Sector)
            {
                match = Find(context, county, county.Name, localities);
            }
            else
            {
                match = address.Commune is null ? null : Find(context, county, address.Commune, localities);
                if (match?.Uat is null && address.Locality is not null)
                {
                    var byLocality = Find(context, county, address.Locality, localities);
                    if (byLocality.Uat is not null && address.Commune is not null)
                    {
                        viaLocality.Add($"{museum.Id}: '{address.Commune}' is no UAT of {county.Name}, read as '{address.Locality}'");
                    }

                    // An ambiguous commune stays the reason when the locality matches nothing either.
                    match = byLocality.Uat is not null || match is null ? byLocality : match;
                }
            }

            if (match is not null)
            {
                tally.Add(match);
            }

            if (match?.Uat is not { } uat)
            {
                var why = match?.Kind == UatMatchKind.Ambiguous ? $"more than one UAT of {county.Name} ({match.Detail}) for" : $"no UAT of {county.Name} named";
                unmatched.Add($"{museum.Id}: {why} '{address.Commune ?? address.Locality}' ('{museum.Address}')");
                continue;
            }

            if (match.Kind is UatMatchKind.Renamed or UatMatchKind.Spelling or UatMatchKind.Village)
            {
                fuzzy.Add($"{museum.Id}: '{match.Label}' ({county.Name}) is {uat.Id} ({uat.Name}): {match.Detail}");
            }

            if (!placed.TryGetValue(uat.Id, out var list))
            {
                placed[uat.Id] = list = [];
            }

            list.Add(museum);
        }

        if (fuzzy.Count > 0)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{fuzzy.Count} seat addresses name a UAT in another spelling, by a former name or by one of its villages or localities: {string.Join("; ", fuzzy)}.", period);
        }

        if (viaLocality.Count > 0)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{viaLocality.Count} addresses name a commune that is no UAT of the county, so their locality was used: {string.Join("; ", viaLocality)}.", period);
        }

        if (unmatched.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"{unmatched.Count} museum records match no UAT and are not counted: {string.Join("; ", unmatched)}.", period);
        }

        tally.Report(context.Issues, "Museum seats", withMoney: false, period);
        context.Issues.Info("museums.summary", $"{museums.Count} records, {placed.Values.Sum(l => l.Count)} placed in {placed.Count} UATs, {unmatched.Count} unmatched.", period);
        return placed;
    }

    private static UatMatch Find(BuildContext context, GeoEntity county, string name, UatLocalities? localities) =>
        UatNameMatcher.Resolve(context.Geography, county, name, localities);

    /// <summary>The text after "<paramref name="label"/>" of the first value that starts with it; null when none or empty.</summary>
    private static string? After(IEnumerable<string> values, string label) =>
        values.FirstOrDefault(v => v.StartsWith(label, StringComparison.Ordinal)) is { } value && value[label.Length..].Trim() is { Length: > 0 } text
            ? text
            : null;

    private static string Collapse(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
