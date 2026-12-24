using System.Globalization;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>One value of a place's counts: indicator id, period, value.</summary>
public readonly record struct OnrcValue(string Indicator, string Period, double Value);

/// <summary>
/// One ONRC dataset (ADR-0077): its texts, indicators and how a place's counts give its values. Summed indicators are
/// summed up the levels; <see cref="MedianAge"/> (when set) is computed at every level from the merged age counts.
/// </summary>
public sealed record OnrcDataset(
    string Id,
    string Title,
    string Description,
    string TemporalResolution,
    IReadOnlyList<string> Tags,
    IReadOnlyList<IndicatorDefinition> Indicators,
    IReadOnlyList<string> Notes,
    Func<OnrcPlaceCounts, OnrcReduction, IEnumerable<OnrcValue>> Values,
    IndicatorDefinition? MedianAge = null)
{
    /// <summary>The indicators summed up the levels (all but the median).</summary>
    public IReadOnlyList<string> SummedIds => [.. Indicators.Where(i => i.Aggregation == Aggregation.Sum).Select(i => i.Id)];
}

/// <summary>The ONRC datasets: registrations per year, firms by state, age of firms in operation, foreign parents.</summary>
public static class OnrcDatasets
{
    /// <summary>County, region and national values are sums computed by Locatrix.</summary>
    public static readonly IReadOnlyList<string> DerivedLevels = [GeoLevels.Nuts3, GeoLevels.Nuts2, GeoLevels.Country];

    private static readonly string[] GroupIds = ["companies", "sole_traders", "cooperatives", "other"];

    private static readonly string[] GroupNames = ["companies", "sole traders and family businesses", "cooperatives", "other legal forms"];

    private static readonly string[] GroupWhat =
    [
        "companies (SRL, SA, SNC, SCS, SCA, SE)",
        "sole traders and family businesses (PFA, II, IF, PF, AF)",
        "cooperatives (SC, SCE, CA, OC…)",
        "firms of other legal forms (RA, INCD, GIE, GEIE, ALT, N/A, blank)",
    ];

    public const string SeatNote =
        "Firms are counted at their seat as ONRC lists it today: a firm that moved is counted at its last seat for every year, a removed firm at the seat it had when removed. The seat is not where a firm works: Bucharest, Ilfov and county seats hold the seats of firms active elsewhere.";

    public const string PlacementNote =
        "Seats are placed on a municipality (UAT) by county and locality name (\"Sat Y, Comuna Z\", \"Loc. Y, Oraş Z\", \"Municipiul X\", \"Bucureşti Sectorul N\"; villages to their UAT through SIRUTA). Firms whose locality names no UAT (ONRC's \"***localitatea negasita***\", unknown or ambiguous names) are counted in their county's and the national values, in no UAT, so a county can be more than the sum of its UATs; firms with no county only in the national value. The update report gives their numbers per county.";

    public const string DirectionNote =
        "Counts of a register, neither better nor worse: no direction, ranked by size. Only counts per place are published; no firm's name, code, CUI or address.";

    /// <summary>Said with the firms by state instead of <see cref="DirectionNote"/>.</summary>
    public const string StatesNote =
        "Counts of a register, ranked by size; more firms removed, insolvent, in dissolution or inactive is drawn red (lower is better), the other counts are neither better nor worse. Only counts per place are published; no firm's name, code, CUI or address.";

    public const string RegisterNote =
        "Each registration code is counted once (rows that repeat a code are counted at the first one's seat). A firm that changed county got a new code: it is counted as registered in both years.";

    /// <summary>The note naming the package read; Romanian pattern in <c>onrc.json</c>.</summary>
    public static string PackageNote(string package, string date) =>
        $"ONRC open data package {package} on data.gov.ro: the trade register as on {date} (OD_FIRME, OD_STARE_FIRMA, the code list N_STARE_FIRMA); the snapshot's period is that date's year.";

    public static readonly OnrcDataset Registrations = new(
        "ro-onrc-registrations",
        "Firms registered per year (trade register, ONRC)",
        "Firms registered each year in the trade register, by legal-form group, counted at the seat each firm has today, for every municipality (UAT), county, development region and the country, from ONRC's open data. Every firm ever registered is counted, removed ones too.",
        TemporalResolution.Annual,
        ["economy", "firms", "business", "trade register", "ONRC", "registrations", "uat"],
        [
            Count("onrc_registrations", "Firms registered (ONRC)",
                "Firms registered in the trade register in the year, every legal form, counted at today's seat (removed firms at their last seat). County and national values include firms whose seat names no UAT."),
            .. Enumerable.Range(0, 4).Select(g => Count($"onrc_registrations_{GroupIds[g]}", $"Firms registered (ONRC): {GroupNames[g]}",
                $"Firms registered in the trade register in the year that are {GroupWhat[g]}, counted at today's seat.") with { PartOf = "onrc_registrations" }),
        ],
        [
            "Years from 1991 to the last complete year before the register's date; the register's own year is left out until it is complete, and 1990 (the register's first weeks) is not published.",
            SeatNote, RegisterNote, OnrcForms.GroupNote, PlacementNote, DirectionNote,
        ],
        (counts, reduction) => Enumerable.Range(1991, Math.Max(0, reduction.LastYear - 1991)).SelectMany(year =>
        {
            var at = (year - reduction.FirstYear) * OnrcReduction.Groups;
            var period = year.ToString(CultureInfo.InvariantCulture);
            var parts = Enumerable.Range(0, 4).Select(g => new OnrcValue($"onrc_registrations_{GroupIds[g]}", period, counts.Registrations[at + g])).ToList();
            return parts.Prepend(new OnrcValue("onrc_registrations", period, parts.Sum(p => p.Value)));
        }));

    private static readonly (string Id, string Name, string What)[] States =
    [
        ("onrc_firms_removed", "Firms removed from the register (ONRC)", "struck off the register (1084 radiată)"),
        ("onrc_firms_insolvency", "Firms in insolvency or bankruptcy (ONRC)", "in insolvency, bankruptcy or judicial reorganisation"),
        ("onrc_firms_dissolution", "Firms in dissolution or liquidation (ONRC)", "in dissolution or liquidation"),
        ("onrc_firms_inactive", "Firms temporarily inactive (ONRC)", "with their activity interrupted for a time or suspended"),
        ("onrc_firms_operating", "Firms in operation (ONRC)", "in operation (1048 funcțiune) and in none of the other states"),
        ("onrc_firms_other_state", "Firms in another state (ONRC)", "with none of the five states' codes (a merger, a division, a parent company in insolvency, no code)"),
    ];

    public static readonly OnrcDataset ByState = new(
        "ro-onrc-firms-by-state",
        "Firms by state in the trade register (ONRC)",
        "Every firm of the trade register by its state on the register's date (in operation, temporarily inactive, in dissolution or liquidation, in insolvency or bankruptcy, removed), and the firms in operation by legal-form group, at their seat, for every municipality (UAT), county, development region and the country.",
        TemporalResolution.Snapshot,
        ["economy", "firms", "business", "trade register", "ONRC", "insolvency", "uat"],
        [
            Count("onrc_firms_registered", "Firms in the trade register, every state (ONRC)",
                "Every firm the trade register lists, whatever its state (removed firms too), at its seat. County and national values include firms whose seat names no UAT."),
            .. States.Select(s => Count(s.Id, s.Name, $"Firms {s.What} on the register's date, at their seat; one state per firm by the precedence in the notes.") with
            {
                PartOf = "onrc_firms_registered",
                Direction = s.Id is "onrc_firms_operating" or "onrc_firms_other_state" ? null : IndicatorDirection.LowerIsBetter,
            }),
            .. Enumerable.Range(0, 4).Select(g => Count($"onrc_operating_{GroupIds[g]}", $"Firms in operation (ONRC): {GroupNames[g]}",
                $"Firms in operation on the register's date that are {GroupWhat[g]}, at their seat.") with { PartOf = "onrc_firms_operating" }),
        ],
        [OnrcStates.PrecedenceNote, SeatNote, RegisterNote, OnrcForms.GroupNote, PlacementNote, StatesNote],
        (counts, reduction) =>
        {
            var period = reduction.LastYear.ToString(CultureInfo.InvariantCulture);
            var values = new List<OnrcValue> { new("onrc_firms_registered", period, counts.States.Sum()) };
            values.AddRange(States.Select((s, i) => new OnrcValue(s.Id, period, Enumerable.Range(0, 4).Sum(g => counts.States[(i * OnrcReduction.Groups) + g]))));
            var operating = (int)OnrcState.Operating * OnrcReduction.Groups;
            values.AddRange(Enumerable.Range(0, 4).Select(g => new OnrcValue($"onrc_operating_{GroupIds[g]}", period, counts.States[operating + g])));
            return values;
        });

    private static readonly (string Id, string Name, int From, int To)[] AgeBands =
    [
        ("onrc_age_under_1", "Firms in operation registered less than 1 year ago (ONRC)", 0, 0),
        ("onrc_age_1_4", "Firms in operation registered 1 to 4 years ago (ONRC)", 1, 4),
        ("onrc_age_5_9", "Firms in operation registered 5 to 9 years ago (ONRC)", 5, 9),
        ("onrc_age_10_19", "Firms in operation registered 10 to 19 years ago (ONRC)", 10, 19),
        ("onrc_age_20_plus", "Firms in operation registered 20 or more years ago (ONRC)", 20, OnrcReduction.MaxAge),
    ];

    public static readonly IndicatorDefinition MedianAgeIndicator = new(
        "onrc_median_age", "Median age of firms in operation (ONRC)",
        "The median of the completed years between each firm's registration date and the register's date, over the firms in operation with a readable date: the value at position ⌈n/2⌉ of their ages in order. Computed by Clar at each level from all the firms of the place (not from the UATs' medians).",
        "years", Aggregation.None, 0, []);

    public static readonly OnrcDataset Age = new(
        "ro-onrc-firm-age",
        "Age of the firms in operation (trade register, ONRC)",
        "Firms in operation on the register's date by the years since their registration, and their median age, at their seat, for every municipality (UAT), county, development region and the country.",
        TemporalResolution.Snapshot,
        ["economy", "firms", "business", "trade register", "ONRC", "firm age", "uat"],
        [
            .. AgeBands.Select(b => Count(b.Id, b.Name,
                "Firms in operation whose registration date is the given number of completed years before the register's date, at their seat. Age is counted from the registration of the current registration code (a firm that changed county counts from its new code).")),
            MedianAgeIndicator,
        ],
        [
            "Age = completed years between the registration date (DATA_INMATRICULARE) and the register's date; firms in operation only (a firm with several states is counted in one, in the order given in the dataset \"Firms by state in the trade register (ONRC)\"). A place with no firm in operation has no median.",
            SeatNote, RegisterNote, PlacementNote, DirectionNote,
        ],
        (counts, reduction) =>
        {
            var period = reduction.LastYear.ToString(CultureInfo.InvariantCulture);
            return AgeBands.Select(b => new OnrcValue(b.Id, period, Enumerable.Range(b.From, b.To - b.From + 1).Sum(a => counts.Ages[a])));
        },
        MedianAgeIndicator);

    public static readonly OnrcDataset Foreign = new(
        "ro-onrc-foreign-parent",
        "Firms with a parent company abroad and branches in other EU states (ONRC)",
        "Firms in operation whose parent company is registered in another country, and branches opened in other EU member states by firms seated here, from the trade register, for every municipality (UAT), county, development region and the country.",
        TemporalResolution.Snapshot,
        ["economy", "firms", "business", "trade register", "ONRC", "foreign", "uat"],
        [
            Count("onrc_operating_foreign_parent", "Firms in operation with a parent company abroad (ONRC)",
                "Firms in operation whose parent company's country (ONRC's TARA_FIRMA_MAMA, given for branches) is written and is not Romania: mostly branches in Romania of firms registered in other states, at the branch's seat."),
            new IndicatorDefinition("onrc_eu_branches", "Branches in other EU member states of firms seated here (ONRC)",
                "Branches in other EU member states that firms seated in the place registered (ONRC's OD_SUCURSALE_ALTE_STATE_MEMBRE, every branch the list holds), counted at the Romanian firm's seat.",
                "branches", Aggregation.Sum, 0, DerivedLevels, Listing: new IndicatorListing()),
        ],
        [
            "TARA_FIRMA_MAMA is the country of the company that opened a branch (ONRC's description: for branches, the member state where the company that opened the branch in Romania is registered); rows naming Romania are not counted.",
            SeatNote, PlacementNote, DirectionNote,
        ],
        (counts, reduction) =>
        {
            var period = reduction.LastYear.ToString(CultureInfo.InvariantCulture);
            return [new("onrc_operating_foreign_parent", period, counts.ForeignParent[0]), new("onrc_eu_branches", period, counts.EuBranches[0])];
        });

    public static readonly IReadOnlyList<OnrcDataset> All = [Registrations, ByState, Age, Foreign];

    /// <summary>The lower median (position ⌈n/2⌉) of ages counted by completed year; null when there are none.</summary>
    public static double? Median(IReadOnlyList<int> ages)
    {
        ArgumentNullException.ThrowIfNull(ages);
        long total = ages.Sum(a => (long)a);
        if (total == 0)
        {
            return null;
        }

        var position = (total + 1) / 2;
        long seen = 0;
        for (var age = 0; age < ages.Count; age++)
        {
            seen += ages[age];
            if (seen >= position)
            {
                return age;
            }
        }

        return ages.Count - 1;
    }

    /// <summary>
    /// A count of firms. Locatrix publishes only counts per place (no firm's name, code or address, ADR-0077), so the
    /// count has no list of its firms (ADR-0084: the owner chose totals only for ONRC, 2026-12-11).
    /// </summary>
    private static IndicatorDefinition Count(string id, string name, string description) =>
        new(id, name, description, "firms", Aggregation.Sum, 0, DerivedLevels, Listing: new IndicatorListing());
}
