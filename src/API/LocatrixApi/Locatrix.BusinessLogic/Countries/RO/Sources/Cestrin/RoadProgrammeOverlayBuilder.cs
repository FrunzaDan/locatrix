using System.Globalization;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;

/// <summary>
/// <c>ro-road-programme</c> (ADR-0076): every section of CESTRIN's road construction programme as a line, coloured by
/// its stage (read from the programme category), with its road class and the published fields as published; the
/// opening year read from its free text where unambiguous (every unread text reported), and the drawn length checked
/// against the published one (over 10 % apart reported, never corrected).
/// </summary>
public sealed class RoadProgrammeOverlayBuilder : IOverlayBuilder, IRomaniaSpecific
{
    public const string Id = "ro-road-programme";

    public static readonly IReadOnlyDictionary<string, string> StageLabels = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        [RoadProgrammeSource.InUse] = "In use",
        [RoadProgrammeSource.BeingBuilt] = "Being built",
        [RoadProgrammeSource.InTender] = "In tender for the works",
        [RoadProgrammeSource.BeingPrepared] = "Being prepared (studies and design)",
        [RoadProgrammeSource.LocalAuthorities] = "Projects with local authorities",
        [RoadProgrammeSource.Rehabilitation] = "Rehabilitation or modernisation",
        [RoadProgrammeSource.OtherStage] = "Other category",
    };

    /// <summary>Opened (a year or date on a section in use) or planned (an estimate, or a year on a section not in use).</summary>
    public const string Opened = "opened";

    public const string Planned = "planned";

    /// <summary>GeoJSON simplification tolerance in degrees (about 10 m), as the main-roads overlay.</summary>
    public double ToleranceDegrees { get; init; } = 0.0001;

    public string OverlayId => Id;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var programme = await RoadProgrammeSource.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = programme.Rows;
        var sections = programme.Sections;
        context.Issues.Info(IssueCodes.PrivacyWithheld,
            "Not published: " + string.Join("; ", RoadProgrammeSource.Withheld.Select(w => $"{w.Key} ({w.Value})")) + ".",
            RoadProgrammeSource.LayerUrl);
        ReportCategories(sections, context.Issues);
        var asOf = programme.RetrievedAt;
        var openings = sections.ToDictionary(s => s.ObjectId, s => RoadProgrammeSource.ReadOpening(s.OpeningText));
        ReportOpenings(sections, openings, asOf, context.Issues);
        var drawn = sections.ToDictionary(s => s.ObjectId, s => RoadLength.Metres(s.Geometry) / 1000);
        ReportLengths(sections, drawn, context.Issues);

        var order = RoadProgrammeSource.Stages.Reverse().Select((stage, i) => (stage, i)).ToDictionary(x => x.stage, x => x.i, StringComparer.Ordinal);
        var features = sections
            .OrderBy(s => s.Stage == RoadProgrammeSource.BeingBuilt ? int.MaxValue : order[s.Stage])
            .ThenBy(s => s.ObjectId)
            .Select(s => Feature(s, openings[s.ObjectId], drawn[s.ObjectId], asOf.Year))
            .ToList();
        var counts = sections.GroupBy(s => s.Stage).ToDictionary(g => g.Key, g => (Count: g.Count(), Km: g.Sum(s => drawn[s.ObjectId])));
        context.Issues.Info("overlay.groups", string.Join(", ", RoadProgrammeSource.Stages.Where(counts.ContainsKey)
            .Select(s => string.Create(CultureInfo.InvariantCulture, $"{StageLabels[s]}: {counts[s].Count} sections, {counts[s].Km:0.0} km drawn"))));

        var edited = programme.LastEdit?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var draft = new OverlayDraft(
            Id,
            "Road construction programme (motorways, expressways, bypasses)",
            "The sections of the national road company's construction programme as CESTRIN maps them: motorways and expressways in use, being built, in tender and being prepared, bypasses, national roads being rehabilitated and projects with local authorities, with their contractor, progress, dates and value as published.",
            Categories.Transport,
            OverlayGeometry.Line,
            [RoadProgrammeSource.SourceId],
            "as of " + asOf.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            Properties,
            new OverlayStyle(ColorBy: "stage", Categories: [.. RoadProgrammeSource.Stages.Where(s => s != RoadProgrammeSource.OtherStage || counts.ContainsKey(s)).Select(s => new OverlayCategory(s, StageLabels[s]))]),
            [RoadProgrammeSource.ItemUrl, RoadProgrammeSource.LayerUrl],
            asOf,
            edited,
            Notes,
            Decimals: 5);
        return new OverlayBuildOutput(draft, features);
    }

    public static IReadOnlyList<OverlayProperty> Properties { get; } =
    [
        new("stage", "Stage (from the programme category)", OverlayPropertyKind.Text),
        new("roadClass", "Road class (from the road rank)", OverlayPropertyKind.Text),
        new("category", "Programme category (as published)", OverlayPropertyKind.Text),
        new("rank", "Road rank (as published)", OverlayPropertyKind.Text),
        new("road", "Road", OverlayPropertyKind.Text),
        new("sector", "Sector", OverlayPropertyKind.Text),
        new("lot", "Lot", OverlayPropertyKind.Text),
        new("fromKm", "From km", OverlayPropertyKind.Text),
        new("toKm", "To km", OverlayPropertyKind.Text),
        new("lengthKm", "Length (published)", OverlayPropertyKind.Number, "km", 3),
        new("lengthText", "Length as published (text)", OverlayPropertyKind.Text),
        new("drawnKm", "Length of the line as drawn", OverlayPropertyKind.Number, "km", 2),
        new("contractor", "Contractor or partnership (as published)", OverlayPropertyKind.Text),
        new("physicalProgress", "Physical progress (as published)", OverlayPropertyKind.Text),
        new("financialProgress", "Financial progress (as published)", OverlayPropertyKind.Text),
        new("start", "Start (as published)", OverlayPropertyKind.Text),
        new("end", "Completion (as published)", OverlayPropertyKind.Text),
        new("opening", "Opening (as published)", OverlayPropertyKind.Text),
        new("openingYear", "Opening year (read by Locatrix)", OverlayPropertyKind.Number, Decimals: 0),
        new("openingDate", "Opening date (read by Locatrix)", OverlayPropertyKind.Date),
        new("openingStatus", "Opening year: opened or planned (read by Locatrix)", OverlayPropertyKind.Text),
        new("projectValue", "Project value (as published, not a checked amount)", OverlayPropertyKind.Text),
        new("procedure", "Procurement details (as published)", OverlayPropertyKind.Text),
        new("remarks", "Remarks (as published)", OverlayPropertyKind.Text),
        new("siteVideo", "Site video or page", OverlayPropertyKind.Url),
        new("sectionId", "Section id (CESTRIN object id)", OverlayPropertyKind.Text),
    ];

    public static IReadOnlyList<string> Notes { get; } =
    [
        "CESTRIN (CNAIR's road technical centre) publishes the construction programme as a public ArcGIS layer; it edits it continuously and states no date per section (the layer was last edited on the date shown as the source's update). The licence is not stated; the data is public information, reused with credit (Law 179/2022).",
        "The stage is read by Locatrix from the programme category: \"… în folosință\" is in use; \"… în execuție\" being built; \"… în licitație …\" in tender for the works; \"… în pregătire …\" and \"… în faza proiectare …\" being prepared (feasibility study, technical design); \"proiecte în colaborare cu autoritățile locale\" projects with local authorities; \"… în reabilitare/modernizare\" rehabilitation or modernisation. The category is also shown as published.",
        "The road class is read from the road rank: motorway (autostradă), expressway (drum expres), high-speed road (drum de mare viteză), bypass (variantă ocolitoare, drum de ocolire), national road (drum național), connecting or radial road (drum de legătură, drumuri radiale).",
        "The opening year is published by CESTRIN as free text. Locatrix reads a year only from \"ANUL 2013\", a bare year (\"2024\") or a full date (\"30.07.2018\"): on a section in use it is the opening; for \"ESTIMAT …\" texts, and a year not yet passed on a section not in use, it is a planned year; a past year on a section not in use is shown without saying which. Other texts (months, several stages or dates) are left unread; the text is always shown as published.",
        "Lines of projects not yet built (and many projects with local authorities) are drawn by CESTRIN as schematic routes, often far from the length it states; sections whose drawn line and published length differ by more than 10 % are listed in the build report and published as they are.",
        "The contractor, progress, dates and project value are CESTRIN's texts as published; the project value is not a checked amount and mixes values with and without VAT and of design and works.",
        "Not published: the accounts of the people who edit the layer and the source of each drawing, which names the people who sent it.",
        "Modified by Locatrix: the lines are simplified to about 10 m for the map. This is not the official version of the data; use the source for it.",
    ];

    private OverlayFeature Feature(RoadSection s, OpeningYear opening, double drawnKm, int snapshotYear)
    {
        var status = OpeningStatus(s.Stage, opening, snapshotYear);
        var name = s.Road is null ? s.Sector ?? s.Category
            : s.Sector is null || s.Road.Contains(s.Sector, StringComparison.OrdinalIgnoreCase) ? s.Road
            : $"{s.Road} – {s.Sector}";
        return new OverlayFeature($"cestrin-{s.ObjectId.ToString(CultureInfo.InvariantCulture)}", name, Simplify(s.Geometry), new Dictionary<string, object?>
        {
            ["stage"] = s.Stage,
            ["roadClass"] = s.RoadClass,
            ["category"] = s.Category,
            ["rank"] = s.Rank,
            ["road"] = s.Road,
            ["sector"] = s.Sector,
            ["lot"] = s.Lot,
            ["fromKm"] = s.FromKm,
            ["toKm"] = s.ToKm,
            ["lengthKm"] = s.StatedKm,
            ["lengthText"] = s.LengthText,
            ["drawnKm"] = Math.Round(drawnKm, 2, MidpointRounding.AwayFromZero),
            ["contractor"] = s.Contractor,
            ["physicalProgress"] = s.PhysicalProgress,
            ["financialProgress"] = s.FinancialProgress,
            ["start"] = s.StartText,
            ["end"] = s.EndText,
            ["opening"] = s.OpeningText,
            ["openingYear"] = opening.Year,
            ["openingDate"] = opening.Date,
            ["openingStatus"] = status,
            ["projectValue"] = s.ProjectValue,
            ["procedure"] = s.Procedure,
            ["remarks"] = s.Remarks,
            ["siteVideo"] = s.SiteLink,
            ["sectionId"] = s.ObjectId.ToString(CultureInfo.InvariantCulture),
        });
    }

    /// <summary>
    /// What a read year means: opened (a year or date on a section in use), planned (an "ESTIMAT …" text, or a year not
    /// before the snapshot's on a section not in use); null for no read year and for a past year on a section not in use
    /// (neither an opening nor a plan Locatrix can tell).
    /// </summary>
    public static string? OpeningStatus(string stage, OpeningYear opening, int snapshotYear)
    {
        ArgumentNullException.ThrowIfNull(opening);
        return opening.Year is not { } year ? null
            : opening.Kind == OpeningKind.Planned ? Planned
            : stage == RoadProgrammeSource.InUse ? Opened
            : year >= snapshotYear ? Planned
            : null;
    }

    /// <summary>Categories or ranks the stage and class tables do not know: reported with their counts.</summary>
    public static void ReportCategories(IReadOnlyList<RoadSection> sections, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(sections);
        ArgumentNullException.ThrowIfNull(issues);
        var unknownCategories = sections.Where(s => s.Stage == RoadProgrammeSource.OtherStage).GroupBy(s => s.Category).ToList();
        if (unknownCategories.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged,
                $"{unknownCategories.Sum(g => g.Count())} road programme sections have a category Locatrix has no stage for (stage \"other\"): {string.Join("; ", unknownCategories.Select(g => $"\"{g.Key}\" ({g.Count()})"))}",
                RoadProgrammeSource.LayerUrl);
        }

        var unknownRanks = sections.Where(s => s.RoadClass == RoadProgrammeSource.OtherClass).GroupBy(s => s.Rank ?? "(blank)").ToList();
        if (unknownRanks.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged,
                $"{unknownRanks.Sum(g => g.Count())} road programme sections have a road rank Locatrix has no class for (class \"other\"): {string.Join("; ", unknownRanks.Select(g => $"\"{g.Key}\" ({g.Count()})"))}",
                RoadProgrammeSource.LayerUrl);
        }
    }

    /// <summary>
    /// The opening years: every unread text once with its sections, a year on a section in use later than the snapshot,
    /// and why no series of km opened per year is published unless every section in use has a read year (ADR-0076).
    /// </summary>
    public static void ReportOpenings(IReadOnlyList<RoadSection> sections, IReadOnlyDictionary<int, OpeningYear> openings, DateTimeOffset asOf, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(sections);
        ArgumentNullException.ThrowIfNull(openings);
        ArgumentNullException.ThrowIfNull(issues);
        var unread = sections.Where(s => openings[s.ObjectId].Kind == OpeningKind.Unread)
            .GroupBy(s => s.OpeningText!, StringComparer.Ordinal)
            .OrderBy(g => g.Min(s => s.ObjectId))
            .ToList();
        var kinds = sections.GroupBy(s => openings[s.ObjectId].Kind).ToDictionary(g => g.Key, g => g.Count());
        issues.Info("opening.read", string.Join(", ", Enum.GetValues<OpeningKind>().Select(k => $"{k}: {kinds.GetValueOrDefault(k)}"))
            + " (sections by what their opening text says).", RoadProgrammeSource.LayerUrl);
        if (unread.Count > 0)
        {
            issues.Warning("opening.unread",
                $"{unread.Sum(g => g.Count())} road programme sections have an opening text Locatrix does not read as a year ({unread.Count} different texts, each listed below); the text is published as it is.",
                RoadProgrammeSource.LayerUrl);
            foreach (var g in unread)
            {
                issues.Info("opening.unread_text",
                    $"Opening text not read (sections {string.Join(", ", g.Select(s => s.ObjectId))}, {string.Join(", ", g.Select(s => s.Stage).Distinct())}): \"{g.Key.ReplaceLineEndings(" / ")}\"",
                    RoadProgrammeSource.LayerUrl);
            }
        }

        var future = sections.Where(s => s.Stage == RoadProgrammeSource.InUse && openings[s.ObjectId] is { Kind: OpeningKind.Year or OpeningKind.Date, Year: { } y } && y > asOf.Year).ToList();
        if (future.Count > 0)
        {
            issues.Warning(IssueCodes.ValueOutOfRange,
                $"{future.Count} sections in use have an opening year after the snapshot's ({asOf.Year}): {string.Join(", ", future.Select(s => $"{s.ObjectId} ({s.OpeningText})"))}",
                RoadProgrammeSource.LayerUrl);
        }

        var inUse = sections.Where(s => s.Stage == RoadProgrammeSource.InUse).ToList();
        var noYear = inUse.Where(s => openings[s.ObjectId] is not { Kind: OpeningKind.Year or OpeningKind.Date }).ToList();
        if (noYear.Count > 0)
        {
            issues.Info("opening.series_not_published",
                $"No series of km opened per year: {noYear.Count} of {inUse.Count} sections in use have no read opening year ({noYear.Count(s => openings[s.ObjectId].Kind == OpeningKind.Blank)} blank, {noYear.Count(s => openings[s.ObjectId].Kind != OpeningKind.Blank)} other texts): {string.Join(", ", noYear.Select(s => s.ObjectId))}. The owner decides (ADR-0076).",
                RoadProgrammeSource.LayerUrl);
        }
    }

    /// <summary>
    /// The length check (ADR-0076): the drawn line against the published length; over <see cref="RoadProgrammeSource.LengthTolerance"/>
    /// apart is reported (both published as they are), as are published lengths that are not a plain number.
    /// </summary>
    public static void ReportLengths(IReadOnlyList<RoadSection> sections, IReadOnlyDictionary<int, double> drawnKm, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(sections);
        ArgumentNullException.ThrowIfNull(drawnKm);
        ArgumentNullException.ThrowIfNull(issues);
        var far = sections
            .Where(s => s.StatedKm is { } km && Math.Abs(drawnKm[s.ObjectId] - km) > RoadProgrammeSource.LengthTolerance * km)
            .Select(s => string.Create(CultureInfo.InvariantCulture, $"{s.ObjectId} ({s.Road ?? s.Category}: {s.StatedKm:0.###} km stated, {drawnKm[s.ObjectId]:0.##} km drawn, {s.Stage})"))
            .ToList();
        if (far.Count > 0)
        {
            var checkedCount = sections.Count(s => s.StatedKm is not null);
            issues.Warning(IssueCodes.ValueOutOfRange,
                $"{far.Count} of {checkedCount} road programme sections are drawn more than {RoadProgrammeSource.LengthTolerance:P0} longer or shorter than their published length (both published as they are): {string.Join("; ", far)}",
                RoadProgrammeSource.LayerUrl);
        }

        var texts = sections.Where(s => s.StatedKm is null).ToList();
        if (texts.Count > 0)
        {
            issues.Info("length.not_checked",
                $"{texts.Count} road programme sections have no published length that is a plain number, so their line is not checked: "
                + string.Join("; ", texts.Select(s => $"{s.ObjectId} ({(s.LengthText is null ? "blank" : "\"" + s.LengthText.ReplaceLineEndings(" / ") + "\"")})")),
                RoadProgrammeSource.LayerUrl);
        }
    }

    private Geometry Simplify(Geometry line) =>
        ToleranceDegrees > 0 && DouglasPeuckerSimplifier.Simplify(line, ToleranceDegrees) is { IsEmpty: false } simple and (LineString or MultiLineString)
            ? simple
            : line;
}
