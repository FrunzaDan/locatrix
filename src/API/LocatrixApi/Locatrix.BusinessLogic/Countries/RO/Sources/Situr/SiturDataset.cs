using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Situr;

/// <summary>
/// An indicator counted from one SITUR list: the value a row adds (null: the row adds nothing to it). When
/// <paramref name="Itemised"/> the rows are published as the records behind the value (ADR-0083), each weighing what it adds.
/// <paramref name="NoNumber"/> tells a row the measure is about but whose number the register does not give ("-" or blank,
/// which means no value: the register prints no 0 in a measured column): a UAT where every such row has none gets no value,
/// not 0 (reported).
/// </summary>
public sealed record SiturMeasure(
    IndicatorDefinition Indicator, SiturList List, Func<SiturRow, double?> Value, bool Itemised = false, Func<SiturRow, bool>? NoNumber = null);

/// <summary>A cell problem reported per list with its row count (never fixed, never spread): what it is and what it means.</summary>
public sealed record SiturCellCheck(SiturList List, string What, Func<SiturRow, bool> IsProblem);

/// <summary>A dataset counted from SITUR lists: its catalog texts, its measures and the cell problems it reports.</summary>
public sealed record SiturDataset(
    string Id,
    string Title,
    string Description,
    IReadOnlyList<string> Tags,
    IReadOnlyList<SiturMeasure> Measures,
    IReadOnlyList<SiturCellCheck> CellChecks,
    IReadOnlyList<string> Notes)
{
    /// <summary>The lists the measures read, each once, in measure order.</summary>
    public IReadOnlyList<SiturList> Lists => [.. Measures.Select(m => m.List).Distinct()];

    /// <summary>This dataset with the records of the measures <paramref name="which"/> picks (by indicator id) published behind their counts.</summary>
    public SiturDataset Itemise(Func<string, bool> which)
    {
        ArgumentNullException.ThrowIfNull(which);
        return this with { Measures = [.. Measures.Select(m => which(m.Indicator.Id) ? m with { Itemised = true } : m)] };
    }
}

/// <summary>
/// The SITUR datasets (ADR-0076), one per kind of register: accommodation, food service, travel agencies, struck-off and
/// withdrawn entries, information centres, ski slopes and resorts. Every value is a count or a sum of a published column
/// per UAT; county and national values are sums of the UATs (rows on no place are reported, never spread). At most
/// <see cref="MaxIndicators"/> indicators per dataset.
/// </summary>
public static partial class SiturDatasets
{
    /// <summary>The cap on a SITUR dataset's indicators (accommodation has 31).</summary>
    public const int MaxIndicators = 32;

    public static readonly IReadOnlyList<string> DerivedLevels = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>The accommodation types Locatrix groups SITUR's "Tip unitate" into (name keys → group); the notes list them.</summary>
    public static readonly IReadOnlyList<(string Id, string Name, string[] Types)> AccommodationTypes =
    [
        ("hotels", "hotels and apartment hotels", ["HOTEL", "HOTEL APARTAMENT"]),
        ("motels", "motels", ["MOTEL"]),
        ("hostels", "hostels", ["HOSTEL"]),
        ("villas", "tourist villas", ["VILA TURISTICA"]),
        ("chalets", "tourist chalets", ["CABANA TURISTICA"]),
        ("guesthouses", "tourist guesthouses", ["PENSIUNE TURISTICA"]),
        ("farm_guesthouses", "agritourism guesthouses", ["PENSIUNE AGROTURISTICA"]),
        ("rooms_to_rent", "rooms to rent", ["CAMERE DE INCHIRIAT"]),
        ("apartments_to_rent", "apartments to rent", ["APARTAMENTE DE INCHIRIAT"]),
        ("camping", "campsites, camping cabins, bungalows, tourist stops and holiday villages", ["CAMPING", "CASUTE TIP CAMPING", "BUNGALOURI", "SPATII DE CAMPARE", "POPAS TURISTIC", "SAT DE VACANTA"]),
        ("floating", "floating pontoons and river and sea ships", ["PONTON PLUTITOR", "NAVA FLUVIALA", "NAVA MARITIMA"]),
    ];

    private const string ClassifiedNote =
        "Counts entries of the tourism authority's register (SITUR) per municipality (UAT), not every unit that operates: a unit without a valid certificate is not in the list. A value of 0 means the list has none there.";

    private const string PlacementNote =
        "Each row is placed on a UAT by its county and locality names (the commune, town or city first, then the village or locality, through SIRUTA's localities); rows whose locality is blank or names no UAT of their county are not assigned to any place and are listed with their counts in the update report, never shared out among places.";

    private const string SumsNote =
        "County and national values are sums of the UAT values (derived by Clar), so they leave out the rows not assigned to a place.";

    private const string PrivacyNote =
        "Only counts and sums per place are published: no unit's e-mail, web address, registration or tax number.";

    private const string RecordsNote =
        "Each count lists the entries it counted (type, classification, address, locality, places, the certificate or licence number). A unit's name and operator are listed only when the operator's own name shows a company (S.R.L., S.A. and the like) or a public body or association and not a sole trader (P.F.A., I.I., I.F.), and the name is not only a given name; every other entry shows its type and address without a name.";

    public static readonly SiturDataset Accommodation = BuildAccommodation().Itemise(id => id != "accommodation_spaces");

    public static readonly SiturDataset FoodService = BuildFoodService().Itemise(_ => true);

    public static readonly SiturDataset Agencies = BuildAgencies().Itemise(_ => true);

    public static readonly SiturDataset Delisted = BuildDelisted().Itemise(_ => true);

    public static readonly SiturDataset InformationCentres = new SiturDataset(
        "ro-situr-information-centres",
        "Tourist information centres (SITUR), per municipality (UAT)",
        "The national and local tourist information and promotion centres the tourism authority has accredited, counted per municipality, town and commune from the address in its list, with county and national sums.",
        ["tourism", "information centres", "uat"],
        [Count("information_centres", "Accredited tourist information centres", "Tourist information and promotion centres in the tourism authority's list of accredited national and local centres, counted where their address is.", "centres", SiturLists.InformationCentres, _ => true)],
        [],
        [
            "Counts entries of the tourism authority's list of accredited centres per municipality (UAT). A value of 0 means the list has none there.",
            "Each centre is placed on a UAT from its address in the list (\"ALBA, Mun. Alba Iulia, Strada …\": the county, then the town or commune, then a locality when the address names one); addresses that name no UAT of their county are listed in the update report.",
            SumsNote,
            "Each count lists the centres as the list names them, with the address and the certificate number; the administrator is listed only when it is a public body, a company or an association. No telephone, e-mail or web address is published.",
        ]).Itemise(_ => true);

    public static readonly SiturDataset SkiSlopes = BuildSkiSlopes().Itemise(_ => true);

    public static readonly SiturDataset Resorts = BuildResorts().Itemise(_ => true);

    public static readonly IReadOnlyList<SiturDataset> All = [Accommodation, FoodService, Agencies, Delisted, InformationCentres, SkiSlopes, Resorts];

    /// <summary>The level of a SITUR classification ("3 - STELE", "2  - FLORI", "4 - Margarete", "1 STEA", "3"): 1–5, or null.</summary>
    public static int? ClassLevel(string category)
    {
        ArgumentNullException.ThrowIfNull(category);
        var match = ClassRegex().Match(category);
        return match.Success ? match.Groups["n"].Value[0] - '0' : null;
    }

    /// <summary>A whole count cell ("16"); null for "-", blank or anything else.</summary>
    public static double? WholeNumber(string cell)
    {
        ArgumentNullException.ThrowIfNull(cell);
        return Numbers.TryParseFinite(cell, NumberStyles.Integer, out var value) && value >= 0 ? value : null;
    }

    /// <summary>A length in metres ("430", "1076.1"); null for blank or unreadable cells.</summary>
    public static double? Metres(string cell)
    {
        ArgumentNullException.ThrowIfNull(cell);
        return Numbers.TryParseFinite(cell, NumberStyles.Float, out var value) && value >= 0 ? value : null;
    }

    /// <summary>The Locatrix group of an accommodation type ("PENSIUNE TURISTICĂ" → guesthouses), or null for a type not in the list.</summary>
    public static string? AccommodationGroup(string type)
    {
        ArgumentNullException.ThrowIfNull(type);
        var key = NameNormalizer.Key(type);
        return AccommodationTypes.FirstOrDefault(t => t.Types.Contains(key, StringComparer.Ordinal)).Id;
    }

    /// <summary>The Locatrix group of a food service type: restaurants, bars (and cafés) or other; the notes say how.</summary>
    public static string FoodGroup(string type)
    {
        ArgumentNullException.ThrowIfNull(type);
        var key = NameNormalizer.Key(type);
        return key.StartsWith("RESTAURANT", StringComparison.Ordinal) ? "restaurants"
            : key.Split(' ').Any(w => w is "BAR" or "SNACK" or "CAFE" or "CAFENEA" or "DISCO") ? "bars"
            : "other";
    }

    private static SiturDataset BuildAccommodation()
    {
        var list = SiturLists.Accommodation;
        const string Units = "accommodation_units";
        const string Places = "bed_places";
        var measures = new List<SiturMeasure>
        {
            Count(Units, "Classified accommodation units", "Tourist accommodation units with a classification certificate in the tourism authority's register (SITUR), of every type and size.", "units", list, _ => true),
            new(Indicator("accommodation_spaces", "Rooms and other spaces of classified accommodation", "The number of spaces (\"Număr spații\": rooms, apartments, cabins or pitches, as the register counts them for each type) of the classified accommodation units.", "spaces"), list, r => WholeNumber(r["Număr spații"]),
                NoNumber: r => WholeNumber(r["Număr spații"]) is null),
            new(Indicator(Places, "Bed places of classified accommodation", "The number of bed places (\"Număr locuri\") of the classified accommodation units, as the register gives them.", "places"), list, r => WholeNumber(r["Număr locuri"]),
                NoNumber: r => WholeNumber(r["Număr locuri"]) is null),
            Count("accommodation_units_5_places", "Classified accommodation units with at least 5 bed places", "Classified accommodation units whose register entry gives at least 5 bed places: the size INS's tourism statistics count from (units without a number of bed places are left out).", "units", list, r => WholeNumber(r["Număr locuri"]) >= 5),
        };
        foreach (var (id, name, _) in AccommodationTypes)
        {
            measures.Add(Count($"{Units}_{id}", $"Classified accommodation units: {name}", $"Classified accommodation units whose type (SITUR's \"Tip unitate\") is in the group: {name}.", "units", list, r => AccommodationGroup(r["Tip unitate"]) == id, partOf: Units));
        }

        foreach (var (id, name, _) in AccommodationTypes)
        {
            measures.Add(new(Indicator($"{Places}_{id}", $"Bed places of classified accommodation: {name}", $"Bed places of the classified accommodation units whose type (SITUR's \"Tip unitate\") is in the group: {name}.", "places", partOf: Places),
                list, r => AccommodationGroup(r["Tip unitate"]) == id ? WholeNumber(r["Număr locuri"]) : null,
                NoNumber: r => AccommodationGroup(r["Tip unitate"]) == id && WholeNumber(r["Număr locuri"]) is null));
        }

        for (var level = 1; level <= 5; level++)
        {
            var n = level;
            measures.Add(Count($"{Units}_class_{n}", $"Classified accommodation units: {n} {(n == 1 ? "star, flower or daisy" : "stars, flowers or daisies")}",
                $"Classified accommodation units whose classification is {n} (stars for hotels, guesthouses and most types, flowers for agritourism guesthouses, daisies for campsites and similar).", "units", list,
                r => ClassLevel(r[Category(r)]) == n));
        }

        return new SiturDataset(
            "ro-situr-accommodation",
            "Classified tourist accommodation (SITUR), per municipality (UAT)",
            "Tourist accommodation units with a classification certificate in the tourism authority's register, with their rooms and bed places, by type and by classification, counted per municipality, town and commune, with county and national sums.",
            ["tourism", "accommodation", "hotels", "guesthouses", "uat"],
            measures,
            [
                new(list, "no number of spaces (\"-\" or blank): the unit is counted, its spaces are not", r => WholeNumber(r["Număr spații"]) is null),
                new(list, "no number of bed places (\"-\" or blank): the unit is counted, its bed places are not and it is not among the units with at least 5 bed places", r => WholeNumber(r["Număr locuri"]) is null),
                new(list, "a classification without a level of 1 to 5: the unit is counted in the totals and its type, not in a classification", r => ClassLevel(r[Category(r)]) is null),
                new(list, "a type of unit outside Clar's groups: counted in the totals only", r => AccommodationGroup(r["Tip unitate"]) is null),
            ],
            [
                ClassifiedNote,
                "Types are grouped by Clar: hotels with apartment hotels; campsites with camping cabins, bungalows, camping spaces, tourist stops and holiday villages; floating pontoons with river and sea ships. The others are SITUR's own types.",
                "Classifications are counted by their level whatever the symbol: stars, flowers (agritourism guesthouses) or daisies (campsites and similar).",
                "Spaces are SITUR's \"Număr spații\": rooms, apartments, cabins or pitches, depending on the type. Bed places are \"Număr locuri\". Entries with \"-\" in either are counted as units only; how many is in the update report.",
                "INS's tourism statistics (TEMPO TUR101C) count units of at least 5 bed places existing in a year; the indicator of units with at least 5 bed places is the closest to it, and the two are compared per county in the two-source checks.",
                "A municipality whose every unit gives \"-\" for its spaces or bed places has no value of them (not 0: \"-\" is no number, and the register prints no 0); where some units give \"-\", the value sums the numbers given. County and national values sum the numbers given. The update report names these municipalities.",
                PlacementNote,
                SumsNote,
                RecordsNote,
                "Every count lists its units: the units of a type or a classification as one entry each, the bed places (in total and by type) weighing each unit's number of bed places; a unit without the number is not in that list. The spaces are counted from the same entries and not listed again (each unit's entry shows its spaces).",
                PrivacyNote,
            ]);
    }

    private static SiturDataset BuildFoodService()
    {
        var list = SiturLists.FoodService;
        const string Units = "food_units";
        return new SiturDataset(
            "ro-situr-food-service",
            "Classified food service units (SITUR), per municipality (UAT)",
            "Restaurants, bars and other food service units with a classification certificate in the tourism authority's register, counted per municipality, town and commune, with county and national sums.",
            ["tourism", "restaurants", "bars", "food service", "uat"],
            [
                Count(Units, "Classified food service units", "Food service units with a classification certificate in the tourism authority's register (SITUR), of every type.", "units", list, _ => true),
                Count($"{Units}_restaurants", "Classified food service units: restaurants", "Classified food service units whose type starts with \"Restaurant\" (classic, national or local specific, family/guesthouse, self-service, fish, hunting and others).", "units", list, r => FoodGroup(r["Tip structură"]) == "restaurants", partOf: Units),
                Count($"{Units}_bars", "Classified food service units: bars and cafés", "Classified food service units of the bar types: day bar, night bar, snack bar, buffet bar, café-bar or café, club or disco bar.", "units", list, r => FoodGroup(r["Tip structură"]) == "bars", partOf: Units),
                Count($"{Units}_other", "Classified food service units: other types", "Classified food service units of the other types: fast food, pizzeria, brasserie or bistro, terrace, summer garden, wine cellar, beer hall, rotisserie, express buffet, confectioner's and pastry shop.", "units", list, r => FoodGroup(r["Tip structură"]) == "other", partOf: Units),
            ],
            [],
            [
                ClassifiedNote,
                "Types are grouped by Clar from SITUR's \"Tip structură\": restaurants (every type starting with \"Restaurant\"), bars and cafés (day bar, night bar, snack bar, buffet bar, café-bar or café, club or disco bar) and the other types.",
                "Seats (\"Nr. locuri\") are listed in the records as the register gives them; most rows give \"-\" and then show no seats.",
                PlacementNote,
                SumsNote,
                RecordsNote,
                "Each count lists its units (type, classification, address, seats, the certificate number). Only the units' own lists are published: no e-mail, web address, registration or tax number.",
            ]);
    }

    private static SiturDataset BuildAgencies()
    {
        var list = SiturLists.Agencies;
        const string Agencies = "travel_agencies";
        static bool IsType(SiturRow r, string type) => NameNormalizer.Key(r["Tip agenție"]) == type;
        return new SiturDataset(
            "ro-situr-travel-agencies",
            "Licensed travel agencies (SITUR), per municipality (UAT)",
            "Travel agencies with a licence in the tourism authority's register, by type (tour organisers and intermediaries, selling online or not), counted per municipality, town and commune, with county and national sums.",
            ["tourism", "travel agencies", "uat"],
            [
                Count(Agencies, "Licensed travel agencies", "Travel agencies with a licence (or licence annex) in the tourism authority's register (SITUR), of every type.", "agencies", list, _ => true),
                Count($"{Agencies}_organiser", "Licensed travel agencies: tour organisers", "Licensed travel agencies of type \"Organizatoare\" (tour organiser).", "agencies", list, r => IsType(r, "ORGANIZATOARE"), partOf: Agencies),
                Count($"{Agencies}_organiser_online", "Licensed travel agencies: online tour organisers", "Licensed travel agencies of type \"OrganizatoareOnline\" (tour organiser selling online).", "agencies", list, r => IsType(r, "ORGANIZATOAREONLINE"), partOf: Agencies),
                Count($"{Agencies}_intermediary", "Licensed travel agencies: intermediaries", "Licensed travel agencies of type \"Intermediara\" (selling other organisers' packages).", "agencies", list, r => IsType(r, "INTERMEDIARA"), partOf: Agencies),
                Count($"{Agencies}_intermediary_online", "Licensed travel agencies: online intermediaries", "Licensed travel agencies of type \"IntermediaraOnline\" (intermediary selling online).", "agencies", list, r => IsType(r, "INTERMEDIARAONLINE"), partOf: Agencies),
            ],
            [new(list, "a type other than tour organiser or intermediary (with or without \"Online\"): counted in the total only", r => NameNormalizer.Key(r["Tip agenție"]) is not ("ORGANIZATOARE" or "ORGANIZATOAREONLINE" or "INTERMEDIARA" or "INTERMEDIARAONLINE"))],
            [
                "Counts entries of the tourism authority's register of licensed travel agencies (SITUR) per municipality (UAT), where the agency's address is. A value of 0 means the list has none there.",
                "Agencies of the type \"Transfrontaliera\" (cross-border) are in the total only.",
                PlacementNote,
                SumsNote,
                RecordsNote,
                "Only the records and counts are published: no agency's tax or registration number, e-mail or web address.",
            ]);
    }

    private static SiturDataset BuildDelisted()
    {
        static SiturMeasure Delisted(string id, string name, string what, SiturList list) =>
            Count(id, name, $"Entries of SITUR's list of {what}: every entry the list keeps, whatever the year it was struck off or withdrawn.", "units", list, _ => true);
        static SiturMeasure Bad(SiturMeasure measure) => measure with { Indicator = measure.Indicator with { Direction = IndicatorDirection.LowerIsBetter } };
        return new SiturDataset(
            "ro-situr-delisted",
            "Struck-off and withdrawn tourism certificates and licences (SITUR), per municipality (UAT)",
            "Accommodation and food service units whose classification certificates, and travel agencies whose licences, the tourism authority struck off or withdrew, counted per municipality, town and commune from the lists it publishes, with county and national sums.",
            ["tourism", "accommodation", "food service", "travel agencies", "uat"],
            [
                Bad(Delisted("accommodation_struck_off", "Accommodation units struck off", "accommodation units whose classification certificates were struck off (\"radiate\")", SiturLists.AccommodationStruckOff)),
                Bad(Delisted("accommodation_withdrawn", "Accommodation units withdrawn", "accommodation units whose classification certificates were withdrawn (\"retrase\")", SiturLists.AccommodationWithdrawn)),
                Bad(Delisted("food_units_struck_off", "Food service units struck off", "food service units whose classification certificates were struck off (\"radiate\")", SiturLists.FoodServiceStruckOff)),
                Bad(Delisted("food_units_withdrawn", "Food service units withdrawn", "food service units whose classification certificates were withdrawn (\"retrase\")", SiturLists.FoodServiceWithdrawn)),
                Bad(Count("travel_agencies_struck_off", "Travel agencies struck off", "Entries of SITUR's list of travel agencies whose licence or licence annex was struck off (\"radiată\"): every entry the list keeps, whatever the year.", "agencies", SiturLists.AgenciesStruckOff, _ => true)),
                Bad(Count("travel_agencies_withdrawn", "Travel agencies withdrawn", "Entries of SITUR's list of travel agencies whose licence or licence annex was withdrawn (\"retrasă\"): every entry the list keeps, whatever the year.", "agencies", SiturLists.AgenciesWithdrawn, _ => true)),
            ],
            [],
            [
                "Counts the entries of six SITUR lists per municipality (UAT): accommodation and food service units whose classification certificates were struck off or withdrawn, and travel agencies whose licences were. The lists keep entries from several years and most give no date of the decision, so a value is every entry the list holds on its date, not a year's count.",
                "The lists give each entry's reason (\"Motivație\"), not published: struck-off entries (\"radiate\") mostly cite a request to strike off, withdrawn entries (\"retrase\") often cite an inspection report (\"PVCSC\").",
                PlacementNote,
                SumsNote,
                RecordsNote,
                PrivacyNote,
            ]);
    }

    private static SiturDataset BuildSkiSlopes()
    {
        var list = SiturLists.SkiSlopes;
        const string Slopes = "ski_slopes";
        static bool IsLevel(SiturRow r, string level) => NameNormalizer.Key(r["Grad de dificultate"]) == level;
        return new SiturDataset(
            "ro-situr-ski-slopes",
            "Approved ski slopes (SITUR), per municipality (UAT)",
            "Ski slopes with an approval certificate in the tourism authority's list, with their length and difficulty, counted per municipality, town and commune, with county and national sums.",
            ["tourism", "ski", "mountains", "uat"],
            [
                Count(Slopes, "Approved ski slopes", "Ski slopes with an approval certificate (\"omologate\") in the tourism authority's list (SITUR).", "slopes", list, _ => true),
                new(Indicator("ski_slope_length", "Length of approved ski slopes", "The sum of the lengths, in metres, the list gives for the approved ski slopes (\"Lungime (metri)\").", "m"), list, r => Metres(r["Lungime (metri)"]),
                    NoNumber: r => Metres(r["Lungime (metri)"]) is null),
                Count($"{Slopes}_easy", "Approved ski slopes: easy", "Approved ski slopes of difficulty \"Ușoară\" (easy).", "slopes", list, r => IsLevel(r, "USOARA"), partOf: Slopes),
                Count($"{Slopes}_medium", "Approved ski slopes: medium", "Approved ski slopes of difficulty \"Medie\" (medium).", "slopes", list, r => IsLevel(r, "MEDIE"), partOf: Slopes),
                Count($"{Slopes}_difficult", "Approved ski slopes: difficult", "Approved ski slopes of difficulty \"Dificilă\" (difficult).", "slopes", list, r => IsLevel(r, "DIFICILA"), partOf: Slopes),
            ],
            [
                new(list, "no length or an unreadable one: the slope is counted, its length is not", r => Metres(r["Lungime (metri)"]) is null),
                new(list, "no difficulty or another one than easy, medium or difficult: the slope is counted in the total only", r => NameNormalizer.Key(r["Grad de dificultate"]) is not ("USOARA" or "MEDIE" or "DIFICILA")),
            ],
            [
                "Counts entries of the tourism authority's list of approved ski slopes (SITUR) per municipality (UAT), where the list places them. A value of 0 means the list has none there.",
                "A slope is placed from the list's \"Amplasare\" (a commune, town or city, often with a village, or only the name of a ski area) and its county; slopes whose place names no UAT or locality of the county are listed in the update report, never shared out among places.",
                "Slopes with no difficulty in the list are in the total only; the length is the list's, in metres. A municipality whose every slope has no length in the list has no length value (not 0).",
                SumsNote,
                "Each count lists its slopes with the difficulty, the place and the length the list gives, the administrator when it is a company or a public body, and the certificate number; the length of a slope weighs its metres. A slope's name is listed only when its administrator is a company or a public body and the name is not only a given name.",
            ]);
    }

    private static SiturDataset BuildResorts()
    {
        var list = SiturLists.Resorts;
        static bool IsType(SiturRow r, string type) => NameNormalizer.Key(r["Tip"]) == type;
        return new SiturDataset(
            "ro-situr-resorts",
            "Certified tourist resorts (SITUR), per municipality (UAT)",
            "Localities and areas certified as tourist resorts of national or of local interest, from the tourism authority's list, counted per municipality, town and commune, with county and national sums.",
            ["tourism", "resorts", "uat"],
            [
                Count("tourist_resorts", "Certified tourist resorts", "Localities and areas the tourism authority's list certifies as tourist resorts (of national or local interest) in the municipality.", "resorts", list, _ => true),
                Count("tourist_resorts_national", "Certified tourist resorts of national interest", "Localities and areas certified as tourist resorts of national interest (\"National\").", "resorts", list, r => IsType(r, "NATIONAL"), partOf: "tourist_resorts"),
                Count("tourist_resorts_local", "Certified tourist resorts of local interest", "Localities and areas certified as tourist resorts of local interest (\"Local\").", "resorts", list, r => IsType(r, "LOCAL"), partOf: "tourist_resorts"),
            ],
            [new(list, "a type other than national or local: counted in the total only", r => NameNormalizer.Key(r["Tip"]) is not ("NATIONAL" or "LOCAL"))],
            [
                "Counts entries of the tourism authority's list of localities certified as tourist resorts (SITUR) per municipality (UAT). A resort is a locality or an area of a municipality, so a municipality can have several (Mangalia has six) and most have none.",
                "A resort is placed from its name and county: the municipality the name gives (\"Zona turistică a comunei Borș\", \"…, comuna Moroeni\"), else the resort's own name as a municipality or as a locality in SIRUTA (\"Eforie Nord\" is in Eforie; \"Neptun-Olimp\" is read as Neptun). Resorts whose name is neither are listed in the update report.",
                "A row the list repeats with the same name, county and type is counted once; the update report names it.",
                "Each count lists the resorts as the list names them, with their type (national or local interest).",
                SumsNote,
            ]);
    }

    private static SiturMeasure Count(string id, string name, string description, string unit, SiturList list, Func<SiturRow, bool> counts, string? partOf = null) =>
        new(Indicator(id, name, description, unit, partOf), list, r => counts(r) ? 1 : null);

    private static IndicatorDefinition Indicator(string id, string name, string description, string unit, string? partOf = null) =>
        new(id, name, description, unit, Aggregation.Sum, 0, DerivedLevels) { PartOf = partOf };

    /// <summary>The classification column: "Tip categorie" in the list of classified units, "Categorie" in the struck-off and withdrawn lists.</summary>
    private static string Category(SiturRow r) => r["Tip categorie"].Length > 0 ? "Tip categorie" : "Categorie";

    [GeneratedRegex(@"^\s*(?<n>[1-5])\s*(-|STE|FLO|MARG|$)", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex ClassRegex();
}
