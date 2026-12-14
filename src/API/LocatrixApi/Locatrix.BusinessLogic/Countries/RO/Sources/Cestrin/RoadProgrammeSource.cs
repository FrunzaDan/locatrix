using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;

/// <summary>One section of the road construction programme, as CESTRIN publishes it (free texts trimmed, blanks null).</summary>
/// <param name="ObjectId">The layer's <c>objectid</c> (the feature id).</param>
/// <param name="Category">The programme category (<c>categorie_drum</c>), e.g. "AUTOSTRAZI IN FOLOSINTA".</param>
/// <param name="Rank">The road rank (<c>rang_drum</c>), e.g. "AUTOSTRADA".</param>
/// <param name="LengthText">The published length (<c>lungime_km</c>) as text.</param>
/// <param name="Geometry">The line in WGS 84 longitude/latitude (LineString or MultiLineString), as published.</param>
public sealed record RoadSection(
    int ObjectId,
    string Category,
    string? Rank,
    string? Road,
    string? FromKm,
    string? ToKm,
    string? Sector,
    string? Lot,
    string? Contractor,
    string? LengthText,
    string? PhysicalProgress,
    string? FinancialProgress,
    string? StartText,
    string? EndText,
    string? OpeningText,
    string? ProjectValue,
    string? Remarks,
    string? Procedure,
    string? SiteLink,
    Geometry Geometry)
{
    /// <summary>The stage read from <see cref="Category"/> (<see cref="RoadProgrammeSource.Stage"/>).</summary>
    public string Stage => RoadProgrammeSource.Stage(Category);

    /// <summary>The road class read from <see cref="Rank"/> (<see cref="RoadProgrammeSource.RoadClass"/>).</summary>
    public string RoadClass => RoadProgrammeSource.RoadClass(Rank);

    /// <summary>The published length in km when it is a plain number; null otherwise (blank or a text).</summary>
    public double? StatedKm => RoadProgrammeSource.PlainKm(LengthText);
}

/// <summary>The programme as read: the sections, the layer's last edit and where it came from.</summary>
/// <param name="Rows">Features in the answer (also those left out).</param>
/// <param name="LastEdit">The layer's <c>editingInfo.lastEditDate</c>; null when the layer JSON does not give it.</param>
public sealed record RoadProgramme(
    IReadOnlyList<RoadSection> Sections, int Rows, DateTimeOffset? LastEdit, DateTimeOffset RetrievedAt, IReadOnlyList<string> Urls);

/// <summary>What an opening-year text says (ADR-0076).</summary>
public enum OpeningKind
{
    /// <summary>Blank or missing.</summary>
    Blank,

    /// <summary>"ANUL 2013" or a bare "2024": a year.</summary>
    Year,

    /// <summary>A full date "30.07.2018" (also after "DESCHIDERE TRAFIC").</summary>
    Date,

    /// <summary>A Romanian month and year, "IUNIE 2024": the year only (the month is not kept).</summary>
    Month,

    /// <summary>"ESTIMAT …" with one year: a planned year, never an opening.</summary>
    Planned,

    /// <summary>Anything else (stages, several years or dates, words): not read.</summary>
    Unread,
}

/// <summary>An opening-year text read: its kind, the year and, for a full date, the ISO date.</summary>
public sealed record OpeningYear(OpeningKind Kind, int? Year, string? Date);

/// <summary>
/// Reads CESTRIN's road construction programme (ProgramConstructie FeatureServer, layer 0; ArcGIS Online, keyless) through
/// the raw store: the layer JSON (last edit), the feature count and the features as GeoJSON in WGS 84, page by page
/// (<c>resultOffset</c>/<c>resultRecordCount</c>, ordered by <c>objectid</c>). The accounts of the people who edited the
/// layer (<c>created_user</c>, <c>last_edit_user</c>) and the geometry source (<c>sursa_geometrie</c>, which names the
/// people who sent the drawings) are never read into a section.
/// </summary>
public static class RoadProgrammeSource
{
    public const string SourceId = "cestrin-road-programme";

    public const string LayerUrl = "https://services9.arcgis.com/HV2pGmqrtzvagcSy/arcgis/rest/services/ProgramConstructie/FeatureServer/0";

    /// <summary>The ArcGIS item of the public web map (credited as the source page).</summary>
    public const string ItemUrl = "https://www.arcgis.com/home/item.html?id=210f9dcdbeaf48349e3ed19e92ee2f19";

    /// <summary>Features per request, below the layer's <c>maxRecordCount</c> (2,000 on 2026-12-08).</summary>
    public const int PageSize = 1000;

    /// <summary>A section whose drawn line and published length differ by more than this share is reported (ADR-0076).</summary>
    public const double LengthTolerance = 0.10;

    public const string InUse = "in-use";
    public const string BeingBuilt = "being-built";
    public const string InTender = "in-tender";
    public const string BeingPrepared = "being-prepared";
    public const string LocalAuthorities = "local-authorities";
    public const string Rehabilitation = "rehabilitation";
    public const string OtherStage = "other";

    public const string Motorway = "motorway";
    public const string Expressway = "expressway";
    public const string Bypass = "bypass";
    public const string NationalRoad = "national-road";
    public const string HighSpeedRoad = "high-speed-road";
    public const string ConnectingRoad = "connecting-road";
    public const string OtherClass = "other";

    /// <summary>The stages in the order they are listed (the programme's own order of progress first).</summary>
    public static readonly IReadOnlyList<string> Stages = [InUse, BeingBuilt, InTender, BeingPrepared, LocalAuthorities, Rehabilitation, OtherStage];

    /// <summary>The road classes in the order they are listed.</summary>
    public static readonly IReadOnlyList<string> Classes = [Motorway, Expressway, HighSpeedRoad, Bypass, NationalRoad, ConnectingRoad, OtherClass];

    /// <summary>The fields read; the people's accounts and the geometry source are left out (see the class comment).</summary>
    public static readonly IReadOnlyList<string> Fields =
    [
        "objectid", "categorie_drum", "rang_drum", "indicativ_drum", "de_la_km", "pana_la_km", "sectorul", "lotul", "antreprenor",
        "lungime_km", "stadiu_actual_fizic", "stadiu_actual_financiar", "data_inceperii", "data_finalizarii", "an_deschidere",
        "valoare_proiect", "observatii", "detalii_procedura", "link_santier",
    ];

    /// <summary>Fields the layer has that are never published, and why.</summary>
    public static readonly IReadOnlyDictionary<string, string> Withheld = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["created_user"] = "the account of the person who created the feature",
        ["last_edit_user"] = "the account of the person who last edited the feature",
        ["sursa_geometrie"] = "the source of the drawing, which names the people who sent it",
    };

    private static readonly GeometryFactory Wgs84 = new(new PrecisionModel(), 4326);

    public static string QueryUrl(int offset) =>
        string.Create(CultureInfo.InvariantCulture,
            $"{LayerUrl}/query?where=1%3D1&outFields=*&outSR=4326&orderByFields=objectid&resultOffset={offset}&resultRecordCount={PageSize}&f=geojson");

    public static string CountUrl => $"{LayerUrl}/query?where=1%3D1&returnCountOnly=true&f=json";

    public static string LayerJsonUrl => $"{LayerUrl}?f=json";

    /// <summary>
    /// The whole programme: the layer JSON, the count, then pages until one is short; the sections read must match the
    /// count (else the step fails: a half-read programme is never published). Rows without a category or a line are left
    /// out and reported.
    /// </summary>
    public static async Task<RoadProgramme> LoadAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var layer = await raw.GetAsync(SourceId, LayerJsonUrl, ct);
        var lastEdit = LastEdit(layer.ReadAllBytes());
        var countFile = await raw.GetAsync(SourceId, CountUrl, ct);
        var count = Count(countFile.ReadAllBytes());
        var sections = new List<RoadSection>();
        var urls = new List<string> { LayerUrl };
        var rows = 0;
        for (var offset = 0; ; offset += PageSize)
        {
            var url = QueryUrl(offset);
            var page = await raw.GetAsync(SourceId, url, ct);
            var (read, pageRows, more) = ReadPage(page.ReadAllBytes(), issues, url);
            sections.AddRange(read);
            rows += pageRows;
            if (!more && pageRows < PageSize)
            {
                break;
            }

            if (offset > 100 * PageSize)
            {
                throw new InvalidDataException($"The road programme did not end after {offset} features: {url}");
            }
        }

        if (rows != count)
        {
            throw new InvalidDataException($"The road programme counts {count} features but the pages gave {rows}; not published (run with --refresh).");
        }

        var duplicates = sections.GroupBy(s => s.ObjectId).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new InvalidDataException($"Road programme object ids repeat across pages: {string.Join(", ", duplicates.Take(20))}");
        }

        if (lastEdit is null)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, "The layer JSON gives no editingInfo.lastEditDate; the edit date is not stated.", LayerJsonUrl);
        }

        return new RoadProgramme(sections, rows, lastEdit, countFile.RetrievedAt, urls);
    }

    /// <summary>The layer's <c>editingInfo.lastEditDate</c> (Unix milliseconds) as UTC; null when absent.</summary>
    public static DateTimeOffset? LastEdit(byte[] layerJson)
    {
        using var doc = JsonDocument.Parse(layerJson);
        return doc.RootElement.TryGetProperty("editingInfo", out var info)
               && info.TryGetProperty("lastEditDate", out var date)
               && date.TryGetInt64(out var ms)
            ? DateTimeOffset.FromUnixTimeMilliseconds(ms)
            : null;
    }

    /// <summary>The <c>count</c> of a <c>returnCountOnly</c> answer.</summary>
    public static int Count(byte[] json)
    {
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.TryGetProperty("count", out var count) && count.TryGetInt32(out var n)
            ? n
            : throw new InvalidDataException("The count answer has no count: " + System.Text.Encoding.UTF8.GetString(json[..Math.Min(json.Length, 300)]));
    }

    /// <summary>
    /// One GeoJSON page: its sections, the number of features in it and whether the server says more remain
    /// (<c>exceededTransferLimit</c>, at the top or under <c>properties</c>). An ArcGIS error answer throws.
    /// </summary>
    public static (List<RoadSection> Sections, int Rows, bool More) ReadPage(byte[] json, IssueLog issues, string url)
    {
        ArgumentNullException.ThrowIfNull(issues);
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.TryGetProperty("error", out var error))
        {
            throw new InvalidDataException($"The road programme answered an error: {error.GetRawText()}");
        }

        if (!root.TryGetProperty("features", out var features) || features.ValueKind != JsonValueKind.Array)
        {
            throw new InvalidDataException($"The road programme page has no features array: {url}");
        }

        var more = Exceeded(root) || (root.TryGetProperty("properties", out var props) && props.ValueKind == JsonValueKind.Object && Exceeded(props));
        var sections = new List<RoadSection>();
        var dropped = new List<string>();
        var rows = 0;
        foreach (var feature in features.EnumerateArray())
        {
            rows++;
            var p = feature.GetProperty("properties");
            var id = p.TryGetProperty("objectid", out var oid) && oid.TryGetInt32(out var n) ? n : (int?)null;
            var category = Text(p, "categorie_drum");
            var geometry = feature.TryGetProperty("geometry", out var g) ? Line(g) : null;
            if (id is null || category is null || geometry is null)
            {
                dropped.Add(id?.ToString(CultureInfo.InvariantCulture) ?? "(no objectid)");
                continue;
            }

            sections.Add(new RoadSection(
                id.Value, category, Text(p, "rang_drum"), Text(p, "indicativ_drum"), Text(p, "de_la_km"), Text(p, "pana_la_km"),
                Text(p, "sectorul"), Text(p, "lotul"), Text(p, "antreprenor"), Text(p, "lungime_km"), Text(p, "stadiu_actual_fizic"),
                Text(p, "stadiu_actual_financiar"), Text(p, "data_inceperii"), Text(p, "data_finalizarii"), Text(p, "an_deschidere"),
                Text(p, "valoare_proiect"), Text(p, "observatii"), Text(p, "detalii_procedura"), Link(Text(p, "link_santier")), geometry));
        }

        if (dropped.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"{dropped.Count} road programme features have no object id, category or line and are not published: {string.Join(", ", dropped.Take(20))}", url);
        }

        return (sections, rows, more);
    }

    /// <summary>
    /// The programme's 16 categories (<c>categorie_drum</c>, 2026-12-08, normalised) and their stage: in use ("… IN
    /// FOLOSINTA"), being built ("… IN EXECUTIE"), in tender for works ("… IN LICITATIE …"), being prepared ("… IN PREGATIRE
    /// …", "… IN FAZA PROIECTARE …"), with local authorities ("… IN COLABORARE CU AUTORITATILE LOCALE"), rehabilitation
    /// ("… IN REABILITARE/MODERNIZARE"). A category not listed is "other" (reported by the builders).
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> StageOfCategory = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["AUTOSTRAZI IN FOLOSINTA"] = InUse,
        ["DRUMURI EXPRES IN FOLOSINTA"] = InUse,
        ["AUTOSTRAZI IN EXECUTIE / PROIECTARE SI EXECUTIE LUCRARI"] = BeingBuilt,
        ["DRUMURI EXPRES PROIECTE IN EXECUTIE"] = BeingBuilt,
        ["VARIANTE OCOLITOARE PROIECTE IN EXECUTIE"] = BeingBuilt,
        ["AUTOSTRAZI IN LICITATIE FAZA EXECUTIE / PROIECTARE SI EXECUTIE LUCRARI"] = InTender,
        ["DRUM EXPRES IN LICITATIE FAZA EXECUTIE / PROIECTARE SI EXECUTIE LUCRARI"] = InTender,
        ["AUTOSTRAZI IN PREGATIRE FAZA PROIECTARE (SF, PT)"] = BeingPrepared,
        ["DRUMURI EXPRES IN PREGATIRE FAZA PROIECTARE (SF, PT)"] = BeingPrepared,
        ["DRUMURI DE MARE VITEZA IN FAZA PROIECTARE (SF, PT)"] = BeingPrepared,
        ["VARIANTE OCOLITOARE IN PREGATIRE FAZA PROIECTARE/ ELABORARE SF/ ELABORARE SF+PT"] = BeingPrepared,
        ["VARIANTE OCOLITOARE IN PREGATIRE FAZA EXECUTIE LUCRARI"] = BeingPrepared,
        ["PROIECTE IN COLABORARE CU AUTORITATILE LOCALE"] = LocalAuthorities,
        ["VARIANTE OCOLITOARE - PROIECTE IN COLABORARE CU AUTORITATILE LOCALE"] = LocalAuthorities,
        ["DRUMURI NATIONALE IN REABILITARE/ MODERNIZARE"] = Rehabilitation,
        ["VARIANTE OCOLITOARE IN REABILITARE/MODERNIZARE"] = Rehabilitation,
    };

    /// <summary>The stage of a programme category (<see cref="StageOfCategory"/>); "other" when the category is not listed.</summary>
    public static string Stage(string category)
    {
        ArgumentNullException.ThrowIfNull(category);
        return StageOfCategory.GetValueOrDefault(Normalise(category), OtherStage);
    }

    /// <summary>
    /// The road class of a rank (<c>rang_drum</c>): AUTOSTRADA motorway, DRUM EXPRES expressway, DRUM DE MARE VITEZA high-speed
    /// road, VARIANTA OCOLITOARE / DRUM DE OCOLIRE bypass, DRUM NATIONAL national road, DRUM DE LEGATURA / DRUMURI RADIALE
    /// connecting road; blank or anything else "other" (reported by the builders).
    /// </summary>
    public static string RoadClass(string? rank) => Normalise(rank ?? "") switch
    {
        "AUTOSTRADA" => Motorway,
        "DRUM EXPRES" => Expressway,
        "DRUM DE MARE VITEZA" => HighSpeedRoad,
        "VARIANTA OCOLITOARE" or "DRUM DE OCOLIRE" => Bypass,
        "DRUM NATIONAL" => NationalRoad,
        "DRUM DE LEGATURA" or "DRUMURI RADIALE" => ConnectingRoad,
        _ => OtherClass,
    };

    /// <summary>
    /// Reads an opening-year text (<c>an_deschidere</c>, ADR-0076): "ANUL 2013" and a bare "2024" are a year, "30.07.2018"
    /// (also "DESCHIDERE TRAFIC 23.12.2024") a full date, "IUNIE 2024" a month and year (the year is read; a bracket after
    /// it counts only when every year in it is the same), "ESTIMAT …" with exactly one year a planned year; blank is blank;
    /// anything else (stages, several years or dates, deadlines, words) is not read.
    /// </summary>
    public static OpeningYear ReadOpening(string? text)
    {
        var t = Normalise(text ?? "");
        if (t.Length == 0)
        {
            return new OpeningYear(OpeningKind.Blank, null, null);
        }

        if (t.StartsWith("ANUL ", StringComparison.Ordinal) && Year(t[5..]) is { } anul)
        {
            return new OpeningYear(OpeningKind.Year, anul, null);
        }

        if (Year(t) is { } bare)
        {
            return new OpeningYear(OpeningKind.Year, bare, null);
        }

        if (ReadMonth(t) is { } month)
        {
            return new OpeningYear(OpeningKind.Month, month, null);
        }

        var dateText = t.StartsWith("DESCHIDERE TRAFIC ", StringComparison.Ordinal) ? t["DESCHIDERE TRAFIC ".Length..] : t;
        if (DateTime.TryParseExact(dateText, "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) && Plausible(date.Year))
        {
            return new OpeningYear(OpeningKind.Date, date.Year, date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        }

        if (t.StartsWith("ESTIMAT ", StringComparison.Ordinal))
        {
            var years = t.Split(' ').Select(Year).OfType<int>().Distinct().ToList();
            if (years.Count == 1 && t.Split(' ').Count(w => w.Any(char.IsAsciiDigit)) == 1)
            {
                return new OpeningYear(OpeningKind.Planned, years[0], null);
            }
        }

        return new OpeningYear(OpeningKind.Unread, null, null);
    }

    /// <summary>A published length that is a plain number of km ("6.3", "17"); null for blanks and texts ("APROXIMATIV 54 KM").</summary>
    public static double? PlainKm(string? text)
    {
        var t = text?.Trim();
        return !string.IsNullOrEmpty(t) && t.All(c => char.IsAsciiDigit(c) || c == '.') && Numbers.TryParseFinite(t, out var km) && km > 0
            ? km
            : null;
    }

    /// <summary>Upper case, without diacritics, with every run of white space one space, trimmed.</summary>
    public static string Normalise(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var plain = new string(text.Normalize(System.Text.NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray());
        return string.Join(' ', plain.ToUpperInvariant().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }

    private static readonly string[] MonthNames =
        ["IANUARIE", "FEBRUARIE", "MARTIE", "APRILIE", "MAI", "IUNIE", "IULIE", "AUGUST", "SEPTEMBRIE", "OCTOMBRIE", "NOIEMBRIE", "DECEMBRIE"];

    /// <summary>
    /// "IUNIE 2024", or "SEPTEMBRIE 2023 (IN DATA DE 21.09.2023, ...)": the year after a month name, with nothing after it
    /// or a bracket in which every year is that year; null otherwise (a deadline, another year, other words).
    /// </summary>
    private static int? ReadMonth(string t)
    {
        var words = t.Split(' ');
        if (words.Length < 2 || !MonthNames.Contains(words[0]) || Year(words[1]) is not { } year)
        {
            return null;
        }

        if (words.Length == 2)
        {
            return year;
        }

        var rest = string.Join(' ', words.Skip(2));
        if (!rest.StartsWith('(') || !rest.EndsWith(')'))
        {
            return null;
        }

        var years = System.Text.RegularExpressions.Regex.Matches(rest, @"(?<!\d)\d{4}(?!\d)").Select(m => int.Parse(m.Value, CultureInfo.InvariantCulture));
        return years.All(y => y == year) ? year : null;
    }

    private static int? Year(string word) =>
        word.Length == 4 && word.All(char.IsAsciiDigit) && int.Parse(word, CultureInfo.InvariantCulture) is var y && Plausible(y) ? y : null;

    private static bool Plausible(int year) => year is >= 1950 and <= 2100;

    private static bool Exceeded(JsonElement e) =>
        e.TryGetProperty("exceededTransferLimit", out var x) && x.ValueKind == JsonValueKind.True;

    private static string? Text(JsonElement properties, string name) =>
        properties.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(v.GetString())
            ? v.GetString()!.Trim()
            : null;

    /// <summary>A web link kept only when it is an absolute http(s) URL.</summary>
    private static string? Link(string? text) =>
        text is not null && Uri.TryCreate(text, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)
            ? uri.AbsoluteUri
            : null;

    /// <summary>A GeoJSON LineString or MultiLineString as a line in WGS 84; parts with fewer than two points are dropped; null when nothing is left.</summary>
    public static Geometry? Line(JsonElement geometry)
    {
        if (geometry.ValueKind != JsonValueKind.Object || !geometry.TryGetProperty("type", out var type) || !geometry.TryGetProperty("coordinates", out var coordinates))
        {
            return null;
        }

        var parts = type.GetString() switch
        {
            "LineString" => [Part(coordinates)],
            "MultiLineString" => coordinates.EnumerateArray().Select(Part).ToList(),
            _ => new List<LineString?>(),
        };
        var lines = parts.OfType<LineString>().ToArray();
        return lines.Length switch
        {
            0 => null,
            1 => lines[0],
            _ => Wgs84.CreateMultiLineString(lines),
        };
    }

    private static LineString? Part(JsonElement coordinates)
    {
        var points = new List<Coordinate>();
        foreach (var c in coordinates.EnumerateArray())
        {
            var x = c[0].GetDouble();
            var y = c[1].GetDouble();
            if (double.IsFinite(x) && double.IsFinite(y) && (points.Count == 0 || !points[^1].Equals2D(new Coordinate(x, y))))
            {
                points.Add(new Coordinate(x, y));
            }
        }

        return points.Count >= 2 ? Wgs84.CreateLineString([.. points]) : null;
    }
}
