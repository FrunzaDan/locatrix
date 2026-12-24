using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>
/// One archaeological site of the National Archaeological Repertory (RAN). Site-level fields only: the discoverer, the
/// contributors and creators of the record, descriptions and addresses are never read. <paramref name="Longitude"/> and
/// <paramref name="Latitude"/> are null when the record has no coordinates; <paramref name="CoordinateProblem"/> says why
/// a published coordinate could not be read.
/// </summary>
public sealed record RanSite(
    string Code,
    string? Name,
    string? LmiCode,
    string? Types,
    string? Periods,
    string? County,
    string? Commune,
    string? Locality,
    string? Link,
    string? Rights,
    double? Longitude,
    double? Latitude,
    string? CoordinateProblem,
    string? Siruta = null)
{
    public bool HasCoordinates => Longitude is not null && Latitude is not null;
}

/// <summary>
/// The archaeological sites of the National Heritage Institute's repertory (RAN) that have coordinates, as a point layer,
/// from the Europeana EDM XML of data.gov.ro package <c>repertoriul-arheologic-national</c> (2025-10-14, 72 MB, read as a
/// stream). One point per site (the RAN code). The XML publishes a position for a small share of the sites (degrees,
/// minutes, seconds as text); the others are counted and reported, never placed by their locality's centre. Licence: the
/// package says OGL-ROU-1.0 (CKAN <c>uk-ogl</c>) but every record of the file says CC BY-SA 4.0, which is the stricter
/// and is followed: the layer is published under it (ADR-0018).
/// </summary>
public sealed partial class RanSitesOverlayBuilder(LowestLevelPlacing placing) : IOverlayBuilder, IRomaniaSpecific
{
    public const string Package = "repertoriul-arheologic-national";
    public const string SourceId = "inp-ran";
    public const string RightsUrl = "http://creativecommons.org/licenses/by-sa/4.0/";
    public const string LinkBase = "https://ran.cimec.ro/?codran=";

    private const int Samples = 10;

    private static readonly XNamespace Rdf = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    private static readonly XNamespace Edm = "http://www.europeana.eu/schemas/edm/";
    private static readonly XNamespace Dc = "http://purl.org/dc/elements/1.1/";
    private static readonly XNamespace DcTerms = "http://purl.org/dc/terms/";
    private static readonly XNamespace Ore = "http://www.openarchives.org/ore/terms/";

    public string OverlayId => "ro-ran-archaeological-sites";

    /// <summary>Reads the sites of the XML in one forward pass. Public for tests.</summary>
    public static IReadOnlyList<RanSite> Parse(Stream xml)
    {
        ArgumentNullException.ThrowIfNull(xml);
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, IgnoreWhitespace = true, XmlResolver = null };
        using var reader = XmlReader.Create(xml, settings);
        var sites = new List<(string About, RanSite Site)>();
        var links = new Dictionary<string, (string? Link, string? Rights)>(StringComparer.Ordinal);
        while (!reader.EOF)
        {
            if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "ProvidedCHO" && reader.NamespaceURI == Edm.NamespaceName)
            {
                var element = (XElement)XNode.ReadFrom(reader);
                if (Site(element) is { } site)
                {
                    sites.Add(((string?)element.Attribute(Rdf + "about") ?? "", site));
                }
            }
            else if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "Aggregation" && reader.NamespaceURI == Ore.NamespaceName)
            {
                var element = (XElement)XNode.ReadFrom(reader);
                if ((string?)element.Element(Edm + "aggregatedCHO")?.Attribute(Rdf + "resource") is { } about)
                {
                    links[about] = ((string?)element.Element(Edm + "isShownAt")?.Attribute(Rdf + "resource"), (string?)element.Element(Edm + "rights")?.Attribute(Rdf + "resource"));
                }
            }
            else
            {
                reader.Read();
            }
        }

        return [.. sites.Select(s => links.TryGetValue(s.About, out var l) ? s.Site with { Link = l.Link, Rights = l.Rights } : s.Site)];
    }

    /// <summary>One <c>edm:ProvidedCHO</c> as a site; null when it has no site code.</summary>
    public static RanSite? Site(XElement cho)
    {
        ArgumentNullException.ThrowIfNull(cho);
        var identifiers = cho.Elements(Dc + "identifier").Select(e => Collapse(e.Value)).ToList();
        var code = Prefixed(identifiers, "codul sitului:");
        if (code is null)
        {
            return null;
        }

        var types = Romanian(cho.Elements(Dc + "type")).Where(t => t != "sit arheologic");
        var periods = Romanian(cho.Elements(DcTerms + "created"));
        var spatial = cho.Elements(DcTerms + "spatial").Select(e => Collapse(e.Value)).ToList();
        var name = cho.Elements(Dc + "title").Select(e => Collapse(e.Value)).FirstOrDefault(t => t.Length > 0);
        var lon = Prefixed(spatial, "longitudine:");
        var lat = Prefixed(spatial, "latitudine:");
        double? x = null, y = null;
        string? problem = null;
        if (lon is not null || lat is not null)
        {
            x = lon is null ? null : Dms(lon);
            y = lat is null ? null : Dms(lat);
            if (x is null || y is null)
            {
                (x, y) = (null, null);
                problem = $"{code}: longitude '{lon}', latitude '{lat}'";
            }
        }

        return new RanSite(
            code, name, Prefixed(identifiers, "cod LMI 2004:"), Join(types), Join(periods),
            Prefixed(spatial, "județ:"), Prefixed(spatial, "comună:"), Prefixed(spatial, "localitate:"), null, null, x, y, problem, Prefixed(spatial, "SIRUTA:"));
    }

    /// <summary>
    /// Degrees, minutes and seconds as the file writes them (<c>21°41'13"</c>, <c>45º 53' 42</c>, seconds with a decimal
    /// point or comma) as decimal degrees; null when there are not two or three numbers or the minutes or seconds are 60 or more.
    /// </summary>
    public static double? Dms(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var numbers = Number().Matches(text).Select(m => m.Value.Replace(',', '.')).ToList();
        if (numbers.Count is < 2 or > 3 || text.Contains('-', StringComparison.Ordinal))
        {
            return null;
        }

        var parts = new double[3];
        for (var i = 0; i < numbers.Count; i++)
        {
            if (!Numbers.TryParseFinite(numbers[i], out parts[i]))
            {
                return null;
            }
        }

        return parts[0] > 180 || parts[1] >= 60 || parts[2] >= 60 ? null : parts[0] + (parts[1] / 60) + (parts[2] / 3600);
    }

    /// <summary>The repertory's package, its newest dated XML resource and date, the downloaded file and its sites.</summary>
    public static async Task<(CkanPackage Package, CkanResource Resource, string Date, RawFile File, IReadOnlyList<RanSite> Sites)> LoadAsync(
        IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, SourceRegistry.CkanOglRou10, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"{Package} is under '{package.LicenseId ?? "no licence"}', not the OGL-ROU-1.0 the file's records were checked against; not read.");
        }

        var resource = package.Resources
            .Where(r => string.Equals(r.Format, "XML", StringComparison.OrdinalIgnoreCase) && InpCounts.DateOf(r.Url) is not null)
            .OrderByDescending(r => InpCounts.DateOf(r.Url), StringComparer.Ordinal)
            .FirstOrDefault() ?? throw new InvalidDataException($"{Package} has no dated XML resource.");
        var date = InpCounts.DateOf(resource.Url)!;
        issues.Info("source.edition", $"Using {resource.Name} ({date}).", resource.Url);
        var file = await raw.GetAsync(SourceId, resource.Url, ct);
        IReadOnlyList<RanSite> sites;
        await using (var stream = file.OpenRead())
        {
            sites = Parse(stream);
        }

        return (package, resource, date, file, sites);
    }

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var (package, resource, date, file, sites) = await LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = sites.Count;
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var features = Features(sites, locator, context.Geography, context.Issues, context.Bbox, resource.Url);
        var draft = new OverlayDraft(
            OverlayId,
            "Archaeological sites with coordinates (National Archaeological Repertory)",
            "Archaeological sites of the National Archaeological Repertory (RAN) of the National Heritage Institute for which the repertory publishes a position, with their type, period and the link to their RAN record. A small share of the repertory's sites: the others have no coordinates in the published file and are not shown.",
            Categories.Heritage,
            OverlayGeometry.Point,
            [SourceId],
            date[..4],
            [
                new OverlayProperty("lmi", "LMI code", OverlayPropertyKind.Text),
                new OverlayProperty("types", "Type of site", OverlayPropertyKind.Text),
                new OverlayProperty("periods", "Period or culture", OverlayPropertyKind.Text),
                new OverlayProperty("county", "County (as published)", OverlayPropertyKind.Text),
                new OverlayProperty("commune", "Commune (as published)", OverlayPropertyKind.Text),
                new OverlayProperty("locality", "Locality (as published)", OverlayPropertyKind.Text),
                new OverlayProperty("ran", "RAN record", OverlayPropertyKind.Url),
                PlaceMunicipality,
                PlaceUat,
            ],
            new OverlayStyle(),
            [resource.Url],
            file.RetrievedAt,
            package.MetadataModified,
            [
                "From the Europeana EDM XML of the repertory published by the National Heritage Institute on data.gov.ro (package repertoriul-arheologic-national). How many sites it holds and how many have a position is in the update report.",
                "One point per site, by its RAN code. The repertory's positions are the sites' own, written in degrees, minutes and seconds; the sites without a position are counted in the update report and are not placed by their locality's centre.",
                "Type, period, county, commune and locality are as the repertory publishes them (a site may have several types and periods). The LMI code, when the site is also a listed monument, is the 2004 code. The layer of historic monuments shows LMI codes too.",
                "Some positions fall in a different county than the one the repertory names for the site, or are mistyped (degrees, minutes or seconds out of range); the update report counts and lists them. Positions the repertory writes unreadably or outside the country are left out; none is corrected.",
                "Only site-level fields are read: the repertory's descriptions, discoverers, authors and contributors are not published.",
                "Each site's municipality (UAT) is found by Clar in ANCPI's UAT polygons from its position.",
                "The repertory's file states the licence CC BY-SA 4.0 on every record (the data.gov.ro package says OGL-ROU-1.0); this layer is published under CC BY-SA 4.0.",
            ],
            Decimals: 5,
            Licence: SourceRegistry.ById(SourceId).Licence);
        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>The overlay's features, in file order; every problem goes to <paramref name="issues"/>.</summary>
    public static List<OverlayFeature> Features(
        IReadOnlyList<RanSite> sites, LowestLevelLocator locator, GeographyReference geography, IssueLog issues, double[]? bbox = null, string? url = null)
    {
        ArgumentNullException.ThrowIfNull(sites);
        ArgumentNullException.ThrowIfNull(issues);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var features = new List<OverlayFeature>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        List<string> repeated = [], problems = [], otherRights = [], abroad = [];
        var swapped = 0;
        List<string> otherCounty = [];
        var outside = 0;
        var without = 0;
        foreach (var site in sites)
        {
            if (site.Rights != RightsUrl)
            {
                otherRights.Add($"{site.Code}: {site.Rights ?? "none"}");
            }

            if (site.CoordinateProblem is not null)
            {
                problems.Add(site.CoordinateProblem);
            }

            if (!site.HasCoordinates)
            {
                without++;
                continue;
            }

            if (bbox is { Length: 4 } box && (site.Longitude < box[0] || site.Longitude > box[2] || site.Latitude < box[1] || site.Latitude > box[3]))
            {
                abroad.Add($"{site.Code} ({site.Longitude:0.0000}, {site.Latitude:0.0000})");
                swapped += site.Latitude >= box[0] && site.Latitude <= box[2] && site.Longitude >= box[1] && site.Longitude <= box[3] ? 1 : 0;
                continue;
            }

            if (!seen.Add(site.Code))
            {
                repeated.Add(site.Code);
                continue;
            }

            var point = factory.CreatePoint(new Coordinate(site.Longitude!.Value, site.Latitude!.Value));
            var properties = new Dictionary<string, object?>(StringComparer.Ordinal)
            {
                ["lmi"] = site.LmiCode,
                ["types"] = site.Types,
                ["periods"] = site.Periods,
                ["county"] = site.County,
                ["commune"] = site.Commune,
                ["locality"] = site.Locality,
                ["ran"] = site.Link ?? LinkBase + Uri.EscapeDataString(site.Code),
            };
            outside += LowestLevelPlacing.AddPlace(properties, locator, point, geography) ? 0 : 1;
            if (properties.GetValueOrDefault("uat") is string uatId && site.County is not null
                && geography.Matcher.ById(uatId)?.ParentId is { } countyId
                && geography.Matcher.MatchName(GeoLevels.Nuts3, site.County) is { Entity: { } county } && county.Id != countyId)
            {
                otherCounty.Add($"{site.Code} ({site.County}, position in {geography.Matcher.ById(countyId)?.Name})");
            }

            features.Add(new OverlayFeature(site.Code, site.Name ?? $"Archaeological site {site.Code}", point, properties));
        }

        issues.Info("ran.coordinates",
            string.Create(CultureInfo.InvariantCulture,
                $"{sites.Count:N0} sites in the file, {features.Count:N0} with a position ({(sites.Count == 0 ? 0 : 100.0 * features.Count / sites.Count):0.0} %); {without:N0} sites have no position or none that reads ({problems.Count:N0} unreadable) and {abroad.Count:N0} lie outside the country; none is shown, none is placed by its locality."),
            url);
        Report(issues, IssueCodes.ValueInvalid, problems, $"{problems.Count} sites have a position that does not read as degrees, minutes and seconds and are left out", url);
        Report(issues, IssueCodes.ValueInvalid, abroad,
            $"{abroad.Count} sites have a position outside the country's bounding box and are left out ({swapped} of them would fall inside it with longitude and latitude exchanged, which is a guess and is not done)", url);
        Report(issues, "ran.county-disagrees", otherCounty,
            $"{otherCounty.Count} of {features.Count} sites have a position in another county than the one the repertory names; both are published as they are, the position may be mistyped", url);
        Report(issues, IssueCodes.DuplicateObservation, repeated, $"{repeated.Count} site codes repeat; the first of each is kept", url);
        Report(issues, "ran.rights", otherRights, $"{otherRights.Count} records do not state CC BY-SA 4.0 as their rights; the layer's licence may not cover them", url);
        LowestLevelPlacing.ReportOutside(issues, outside, features.Count, "sites", url);
        if (features.Count == 0)
        {
            throw new InvalidDataException($"No site with a position could be read from {sites.Count} sites.");
        }

        return features;
    }

    private static readonly OverlayProperty PlaceMunicipality = new("municipality", "Municipality (UAT)", OverlayPropertyKind.Text);

    private static readonly OverlayProperty PlaceUat = new("uat", "UAT code", OverlayPropertyKind.Text);

    private static void Report(IssueLog issues, string code, List<string> items, string message, string? url)
    {
        if (items.Count > 0)
        {
            issues.Warning(code, $"{message}: {string.Join("; ", items.Take(Samples))}{(items.Count > Samples ? "; …" : "")}.", url);
        }
    }

    /// <summary>The Romanian-language values (not the vocabulary links of the same element), without repeats.</summary>
    private static IEnumerable<string> Romanian(IEnumerable<XElement> elements) =>
        elements.Where(e => (string?)e.Attribute(XNamespace.Xml + "lang") == "ro").Select(e => Collapse(e.Value)).Where(t => t.Length > 0).Distinct(StringComparer.Ordinal);

    private static string? Join(IEnumerable<string> values) => values.ToList() is { Count: > 0 } list ? string.Join("; ", list) : null;

    private static string? Prefixed(IEnumerable<string> values, string prefix) =>
        values.FirstOrDefault(v => v.StartsWith(prefix, StringComparison.Ordinal)) is { } hit && hit[prefix.Length..].Trim() is { Length: > 0 } rest ? rest : null;

    private static string Collapse(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    [GeneratedRegex(@"\d+(?:[.,]\d+)?")]
    private static partial Regex Number();
}
