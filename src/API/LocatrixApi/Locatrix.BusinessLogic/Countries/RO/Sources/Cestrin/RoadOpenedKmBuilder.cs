using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;

/// <summary>
/// <c>ro-road-opened-km</c> (ADR-0076, wave F): km of the programme's sections in use by the year their opening text states
/// (<see cref="RoadProgrammeSource.ReadOpening"/>: a year, a month and year, a full date), in every UAT, county and the
/// country. The lines are clipped and measured as in <see cref="RoadProgrammeKmBuilder"/> (a road drawn twice counts once).
/// A section in use whose text states no year is in no year: its km are stated in the dataset's note and listed in the
/// build report. Years in which no read section opened are not published (no value is not a zero).
/// </summary>
public sealed class RoadOpenedKmBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string Id = "ro-road-opened-km";

    public const string IndicatorIdOpened = "road_opened_km";

    public const int Decimals = 1;

    private const string Unknown = "unknown";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public string DatasetId => Id;

    public IReadOnlyCollection<string> IndicatorIds => [IndicatorIdOpened];

    public DatasetChecks Checks => new(Id,
        [
            new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, [IndicatorIdOpened], null, IssueSeverity.Error),
            new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [IndicatorIdOpened], null, IssueSeverity.Error),
        ],
        [new RangeCheck([IndicatorIdOpened], 0, null, null, IssueSeverity.Error)],
        [], [],
        new Dictionary<string, int>(StringComparer.Ordinal) { [IndicatorIdOpened] = Decimals });

    public static IndicatorDefinition Indicator() => new(
        IndicatorIdOpened, "Programme roads opened per year",
        "Km of the sections of the road construction programme now in use whose opening text (CESTRIN for CNAIR) states the year they opened, inside the place: each section's line clipped by the place's boundary and measured on the ellipsoid; county and national values are sums.",
        "km", Aggregation.Sum, Decimals, Derived);

    /// <summary>The year an in-use section opened as its text states it; null when the text states none (blank, planned or not read).</summary>
    public static int? OpenedYear(RoadSection section, DateTimeOffset asOf)
    {
        ArgumentNullException.ThrowIfNull(section);
        var opening = RoadProgrammeSource.ReadOpening(section.OpeningText);
        return section.Stage == RoadProgrammeSource.InUse && opening is { Kind: OpeningKind.Year or OpeningKind.Date or OpeningKind.Month, Year: { } y } && y <= asOf.Year
            ? y
            : null;
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var programme = await RoadProgrammeSource.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = programme.Rows;
        var polygonIssues = new IssueLog();
        var lowest = CountryPacks.LowestLevelPolygonsOf(context.Country);
        var polygons = await lowest.LoadAsync(context.Geography, polygonIssues, ct);
        if (polygonIssues.HasErrors)
        {
            throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", polygonIssues.Issues.Select(i => i.Message)));
        }

        var uats = context.Geography.AtLevel(GeoLevels.Lau).Select(u => u.Id).ToHashSet(StringComparer.Ordinal);
        var known = polygons.Where(p => uats.Contains(p.Key)).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal);
        var missing = uats.Where(u => !known.ContainsKey(u)).Order(StringComparer.Ordinal).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"{missing.Count} UATs have no polygon ({string.Join(", ", missing.Take(10))}); km per place would be incomplete.");
        }

        var asOf = programme.RetrievedAt;
        var inUse = programme.Sections.Where(s => s.Stage == RoadProgrammeSource.InUse).ToList();
        var clip = RoadProgrammeKmBuilder.Clip(inUse, known, s => (OpenedYear(s, asOf)?.ToString(CultureInfo.InvariantCulture) ?? Unknown, string.Empty));
        var years = inUse.Select(s => OpenedYear(s, asOf)).OfType<int>().Distinct().Order().ToList();
        var observations = Observations(clip.Metres, years, context.Geography);
        var unknown = UnknownOf(inUse, clip, asOf);
        ReportUnknown(inUse, unknown, context.Issues);
        context.Issues.Info("value.totals", string.Create(CultureInfo.InvariantCulture,
            $"{inUse.Count} sections in use, {inUse.Count - unknown.Sections.Count} with an opening year in {years.Count} years ({years.FirstOrDefault()} to {years.LastOrDefault()}), {unknown.Km:0.0} km in {unknown.Sections.Count} sections without one."),
            RoadProgrammeSource.LayerUrl);

        var draft = new DatasetDraft(
            Id,
            "Road construction programme: km opened per year",
            "Km of the national road company's programme roads in use (motorways, expressways and a few national roads; CESTRIN for CNAIR) by the year their opening text states, inside every municipality, town and commune (UAT), county and the country. Computed by Clar from CESTRIN's lines and ANCPI's UAT boundaries; sections whose text states no year are not in any year.",
            Categories.Transport,
            ["roads", "motorways", "expressways", "road construction", "infrastructure", "uat", "county"],
            [RoadProgrammeSource.SourceId, .. lowest.SourceIds],
            TemporalResolution.Annual,
            "At every data update (CESTRIN edits the programme continuously)",
            [Indicator()],
            [RoadProgrammeSource.ItemUrl, RoadProgrammeSource.LayerUrl, lowest.SourceUrl],
            programme.RetrievedAt,
            programme.LastEdit?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            Notes(unknown));
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The in-use sections with no stated opening year, their km inside the UATs and what their texts are.</summary>
    public sealed record UnknownYear(IReadOnlyList<RoadSection> Sections, double Km, int Blank, int Planned, int Other);

    public static UnknownYear UnknownOf(IReadOnlyList<RoadSection> inUse, RoadProgrammeKmBuilder.ClipResult clip, DateTimeOffset asOf)
    {
        ArgumentNullException.ThrowIfNull(inUse);
        ArgumentNullException.ThrowIfNull(clip);
        var none = inUse.Where(s => OpenedYear(s, asOf) is null).ToList();
        var kinds = none.Select(s => RoadProgrammeSource.ReadOpening(s.OpeningText).Kind).ToList();
        var km = clip.Metres.Values.Sum(v => v.Where(p => p.Key.Stage == Unknown).Sum(p => p.Value)) / 1000;
        return new UnknownYear(none, km, kinds.Count(k => k == OpeningKind.Blank), kinds.Count(k => k == OpeningKind.Planned), kinds.Count(k => k is OpeningKind.Unread or OpeningKind.Year or OpeningKind.Date or OpeningKind.Month));
    }

    public static IReadOnlyList<string> Notes(UnknownYear unknown)
    {
        ArgumentNullException.ThrowIfNull(unknown);
        return
        [
            "The year is the one the section's opening text states (CESTRIN's free text): a year (\"ANUL 2013\", \"2024\"), a month and year (\"IUNIE 2024\") or a full date (\"30.07.2018\"). A text with several years or stages (for example one date per stage) is not read. Years in which no read section opened are not published.",
            string.Create(CultureInfo.InvariantCulture,
                $"Sections in use whose text states no year are in no year: {unknown.Km:0.0} km in {unknown.Sections.Count} sections ({unknown.Blank} blank, {unknown.Planned} with an estimate, {unknown.Other} with another text), listed in the update report. The series is therefore not the whole of the programme roads in use."),
            "Each section's line is clipped by the full-resolution UAT polygons of ANCPI and measured on the GRS 80 ellipsoid; a road drawn twice in the same stage counts once. County and national values are the sums of their UATs.",
            "More or fewer km of road is neither better nor worse here.",
        ];
    }

    /// <summary>A value for every UAT, every read year; then each county's sum and the country's; km rounded to the metre.</summary>
    public static List<Observation> Observations(
        IReadOnlyDictionary<string, Dictionary<(string Stage, string Class), double>> metres, IReadOnlyList<int> years, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(metres);
        ArgumentNullException.ThrowIfNull(years);
        ArgumentNullException.ThrowIfNull(geography);
        var observations = new List<Observation>();
        var countyKm = new Dictionary<(string County, string Period), double>();
        foreach (var uat in geography.AtLevel(GeoLevels.Lau).OrderBy(u => u.Id, StringComparer.Ordinal))
        {
            var byKey = metres.GetValueOrDefault(uat.Id) ?? [];
            foreach (var year in years)
            {
                var period = year.ToString("D4", CultureInfo.InvariantCulture);
                var km = Math.Round(byKey.Where(p => p.Key.Stage == period).Sum(p => p.Value) / 1000, 3, MidpointRounding.AwayFromZero);
                observations.Add(new Observation(IndicatorIdOpened, uat.Id, period, km));
                if (uat.ParentId is { } county)
                {
                    countyKm[(county, period)] = countyKm.GetValueOrDefault((county, period)) + km;
                }
            }
        }

        foreach (var ((county, period), km) in countyKm.OrderBy(c => c.Key.County, StringComparer.Ordinal).ThenBy(c => c.Key.Period, StringComparer.Ordinal))
        {
            observations.Add(new Observation(IndicatorIdOpened, county, period, Math.Round(km, 3, MidpointRounding.AwayFromZero)));
        }

        foreach (var year in years)
        {
            var period = year.ToString("D4", CultureInfo.InvariantCulture);
            var sum = countyKm.Where(c => c.Key.Period == period).Sum(c => Math.Round(c.Value, 3, MidpointRounding.AwayFromZero));
            observations.Add(new Observation(IndicatorIdOpened, geography.CountryCode, period, Math.Round(sum, 3, MidpointRounding.AwayFromZero)));
        }

        return observations;
    }

    /// <summary>Warning: the in-use sections whose text states no year, with their texts and km; never silent.</summary>
    public static void ReportUnknown(IReadOnlyList<RoadSection> inUse, UnknownYear unknown, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(inUse);
        ArgumentNullException.ThrowIfNull(unknown);
        ArgumentNullException.ThrowIfNull(issues);
        if (unknown.Sections.Count == 0)
        {
            return;
        }

        issues.Warning("opening.km_without_year", string.Create(CultureInfo.InvariantCulture,
                $"{unknown.Sections.Count} of {inUse.Count} road programme sections in use state no opening year, so their {unknown.Km:0.0} km are in no year of the km opened per year ({unknown.Blank} blank, {unknown.Planned} \"ESTIMAT\", {unknown.Other} other texts): {string.Join("; ", unknown.Sections.Select(s => $"{s.ObjectId} ({s.Road ?? s.Category}: \"{(s.OpeningText ?? "blank").ReplaceLineEndings(" / ")}\")"))}"),
            RoadProgrammeSource.LayerUrl);
    }
}
