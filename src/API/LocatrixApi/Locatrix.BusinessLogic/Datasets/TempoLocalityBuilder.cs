using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.InsTempo;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// One indicator read from a TEMPO matrix: the option of the matrix's first (category) dimension that holds it, or null
/// when the matrix has no category dimension (it starts with the county: "… pe judete si localitati").
/// </summary>
public sealed record TempoIndicator(string Matrix, string? Option, IndicatorDefinition Definition);

/// <param name="SumOver">
/// Labels of dimensions between the category and the county that have no "Total" option and whose options Locatrix adds
/// up (e.g. SAN104B's "Forme de proprietate": public, mixed, private). Any other such dimension must have a "Total"
/// option, which is selected; otherwise the build fails.
/// </param>
/// <param name="FirstYear">First year published; null = <see cref="TempoLocalityBuilder.FromYear"/>.</param>
public sealed record TempoLocalitySpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicator> Indicators,
    IReadOnlyList<string> Notes,
    IReadOnlyList<string>? SumOver = null,
    int? FirstYear = null);

/// <summary>
/// A dataset from INS TEMPO matrices laid out "by &lt;category&gt;, county (Judete) and locality (Localitati)", per year
/// (the category is optional; extra dimensions before the county are fixed at their "Total" or, when the spec says so,
/// added up: see <see cref="TempoLocalitySpec.SumOver"/>). UATs by the SIRUTA code in the locality label, counties and
/// the country from INS's TOTAL rows (nothing is summed across places by Locatrix).
///
/// The pivot service leaves zero values out (verified 2026-12-02 on LOC104B, TUR104E and SCL103D: no row is ever 0, and
/// in every county checked the TOTAL row equals the sum of the locality rows returned). So a locality the matrix lists for
/// a county but returns no row for is 0, and is published as 0 only when that county's total equals the sum of the rows
/// returned; otherwise it is left out and reported. UATs the matrix does not list at all have no value.
/// </summary>
public sealed partial class TempoLocalityBuilder(TempoClient tempo, TempoLocalitySpec spec) : IDatasetBuilder
{
    public const int FromYear = 2015;

    /// <summary>
    /// Most cells (product of the selected options) asked for in one pivot query. The largest query that worked before
    /// chunking (SAN104B, 2026-12-02) had 18,975 cells; anything up to this size is sent as one query, as before.
    /// </summary>
    public const int MaxCells = 20_000;

    public string DatasetId => spec.DatasetId;

    public TempoLocalitySpec Spec => spec;

    public static TempoLocalityBuilder DwellingsCompleted(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-dwellings-completed",
        "Dwellings completed per municipality (UAT)",
        "New dwellings completed during the year in every municipality, town and commune (UAT), with INS's county and national totals.",
        Categories.Housing, ["housing", "dwellings", "construction", "uat"],
        [
            new("LOC104B", "Total", new IndicatorDefinition(
                "dwellings_completed", "Dwellings completed",
                "New dwellings completed and accepted by their owners during the year, all sources of funding (public and private).",
                "dwellings", Aggregation.Sum, 0, [])),
        ],
        [
            "INS definition: a dwelling completed in a year is one built entirely in that year (foundation included), not existing before, with all planned works done and accepted by its owner.",
            "Source: INS's exhaustive annual survey of dwelling construction, which also counts dwellings that people build themselves, as reported by the local councils.",
        ]));

    public static TempoLocalityBuilder Tourism(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-tourism-uat",
        "Tourist arrivals and overnight stays per municipality (UAT)",
        "Tourists (Romanian and foreign) arriving at, and nights spent in, tourist accommodation in every municipality that has some, with INS's county and national totals.",
        Categories.Tourism, ["tourism", "arrivals", "overnight stays", "accommodation", "uat"],
        [
            new("TUR104E", "Total", new IndicatorDefinition(
                "tourist_arrivals", "Tourist arrivals",
                "Tourists (Romanian and foreign) arriving at tourist accommodation with at least 5 bed places, all types of accommodation.",
                "persons", Aggregation.Sum, 0, [])),
            new("TUR105E", "Total", new IndicatorDefinition(
                "tourist_nights", "Overnight stays",
                "Nights spent by tourists in tourist accommodation with at least 5 bed places, all types of accommodation.",
                "nights", Aggregation.Sum, 0, [])),
        ],
        [
            "INS counts as tourists all people (Romanian and foreign) travelling outside the locality where they live, for less than 12 months, who stay at least one night in tourist accommodation, for a main purpose other than paid work there.",
            "INS surveys tourist accommodation with at least 5 bed places. Only municipalities that have had such accommodation are listed by INS; the others have no value here.",
            "INS notes that its territorial offices may revise locality values for the last year surveyed without changing county totals, and that 2021 and 2022 were revised to include rooms and apartments for rent.",
        ]));

    public static TempoLocalityBuilder SchoolPopulation(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-school-population",
        "School population per municipality (UAT)",
        "Children, pupils and students enrolled at the start of the school year in every municipality, town and commune (UAT), with INS's county and national totals.",
        Categories.Education, ["education", "pupils", "students", "school population", "uat"],
        [
            new("SCL103D", "Total", new IndicatorDefinition(
                "school_population", "School population (all levels)",
                "Children in crèches and kindergartens, pupils and university students enrolled, all levels and forms of education. University students are counted where their faculty is.",
                "persons", Aggregation.Sum, 0, [])),
            new("SCL103D", "Copii inscrisi in gradinite", new IndicatorDefinition(
                "children_kindergarten", "Children in kindergarten",
                "Children enrolled in kindergartens (pre-primary education, ISCED 02).",
                "persons", Aggregation.Sum, 0, [])),
            new("SCL103D", "Elevi inscrisi in invatamantul preuniversitar", new IndicatorDefinition(
                "pupils_preuniversity", "Pupils in pre-university education",
                "Pupils enrolled in primary, lower secondary, upper secondary (high school), vocational, post-secondary and foremen education; crèches and kindergartens are not included.",
                "persons", Aggregation.Sum, 0, [])),
        ],
        [
            "INS surveys every education unit at the start of each school (academic) year. Periods are INS's year labels (\"Anul 2025\" → 2025).",
            "University students are counted in the locality of their faculty, so university towns have a high total; use \"Pupils in pre-university education\" to compare places.",
            "Crèches are included in the total from the 2014/2015 school year.",
        ]));

    public static TempoLocalityBuilder DwellingStock(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-dwelling-stock",
        "Dwelling stock per municipality (UAT)",
        "Dwellings existing at the end of each year in every municipality, town and commune (UAT), public and private, with INS's county and national totals.",
        Categories.Housing, ["housing", "dwellings", "housing stock", "uat"],
        [
            new("LOC101B", "Total", new IndicatorDefinition(
                "dwellings_stock", "Dwellings (stock at year end)",
                "Dwellings existing on 31 December, all forms of ownership. A dwelling is one or more rooms with their annexes, functionally independent, with a separate entrance, built or converted for one household.",
                "dwellings", Aggregation.Sum, 0, [])),
        ],
        [
            "INS derives the stock from the latest population and housing census, adding new dwellings and conversions and removing demolitions every year.",
            "INS recalculated the stock for 2021, 2022 and 2023 after the final results of the 2021 census; earlier years still rest on the 2011 census, so the series has a break between 2020 and 2021 (national stock 9,156,311 at the end of 2020 and 9,930,134 at the end of 2021).",
        ]));

    public static TempoLocalityBuilder VitalEvents(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-vital-events-uat",
        "Live births and deaths per municipality (UAT)",
        "Live births and deaths during the year, by the domicile of the mother or of the deceased, in every municipality, town and commune (UAT), with INS's county and national totals.",
        Categories.Demographics, ["population", "births", "deaths", "natural change", "uat"],
        [
            new("POP201D", null, new IndicatorDefinition(
                "live_births", "Live births",
                "Children born alive during the year, counted where the mother (or legal representative) has her domicile or usual residence.",
                "persons", Aggregation.Sum, 0, [])),
            new("POP206D", null, new IndicatorDefinition(
                "deaths", "Deaths",
                "Deaths during the year, counted at the last domicile or usual residence of the deceased.",
                "persons", Aggregation.Sum, 0, [])),
        ],
        [
            "Since 2012 INS counts births and deaths of people with a domicile or a usual residence in Romania, registered by Romanian civil registry offices.",
            "INS revises the last year as late registrations arrive (events of year T registered up to April of T+3); 2023 is revised, earlier years are final.",
        ]));

    public static TempoLocalityBuilder MedicalStaff(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-medical-staff-uat",
        "Medical staff per municipality (UAT)",
        "Doctors, family doctors, dentists, pharmacists and mid-level medical staff working in every municipality, town and commune (UAT), public and private sector, with INS's county and national totals.",
        Categories.Health, ["health", "doctors", "medical staff", "pharmacists", "uat"],
        [
            new("SAN104B", "Medici", new IndicatorDefinition(
                "doctors", "Doctors",
                "Physicians of all specialties, family doctors included, counted once, at the health unit of their main job (INS annual survey of the health network).",
                "persons", Aggregation.Sum, 0, [])),
            new("SAN104B", "din total medici: medici de familie", new IndicatorDefinition(
                "family_doctors", "Family doctors",
                "Family doctors, a subset of the doctors (INS: \"din total medici: medici de familie\").",
                "persons", Aggregation.Sum, 0, [])),
            new("SAN104B", "Stomatologi", new IndicatorDefinition(
                "dentists", "Dentists",
                "Dentists (medici stomatologi), counted at the health unit of their main job.",
                "persons", Aggregation.Sum, 0, [])),
            new("SAN104B", "Farmacisti", new IndicatorDefinition(
                "pharmacists", "Pharmacists",
                "Pharmacists, counted at the health unit of their main job (INS counts pharmacies among health units).",
                "persons", Aggregation.Sum, 0, [])),
            new("SAN104B", "Personal sanitar mediu", new IndicatorDefinition(
                "mid_level_medical_staff", "Mid-level medical staff",
                "INS's personal sanitar mediu: nurses, pharmacy assistants, medical technicians, midwives, laboratory staff and similar staff with secondary medical training.",
                "persons", Aggregation.Sum, 0, [])),
        ],
        [
            "INS counts medical staff once, at the health unit of their main job, so values show where staff work, not where patients live: towns with hospitals serve their surroundings.",
            "SAN104B gives each category by form of ownership (public, mixed, private) with no total; Locatrix adds the three forms up. INS's county and national rows are added up the same way.",
            "From 1993 INS includes the medical staff of other ministries with their own health network (transport, justice, defence) and of units for people with disabilities and residential units for the elderly.",
        ],
        SumOver: ["Forme de proprietate"]));

    public static TempoLocalityBuilder WaterNetwork(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-water-network-uat",
        "Drinking-water distribution network per municipality (UAT)",
        "Length of the public drinking-water distribution network in every municipality, town and commune (UAT) that INS lists, from 1990, with INS's county and national totals.",
        Categories.Infrastructure, ["infrastructure", "utilities", "water supply", "networks", "uat"],
        [
            new("GOS106B", null, new IndicatorDefinition(
                "water_network_km", "Drinking-water distribution network",
                "Total simple length of the pipes that carry drinking water from the supply mains or pumping stations to the consumers' connection points: service pipes and main and secondary distribution pipes; two pipes on one street both count. House connections and supply mains are not included (INS definition).",
                "km", Aggregation.Sum, 1, [])),
        ],
        [
            "Source: INS's statistical survey of water supply, sewerage, sanitation and heat distribution (survey 5601).",
            "INS lists only some municipalities in this matrix; the others have no value here (no row at all, which is not the same as a recorded 0).",
        ],
        FirstYear: 1990));

    public static TempoLocalityBuilder SewerNetwork(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-sewer-network-uat",
        "Public sewer network per municipality (UAT)",
        "Length of the public sewer network in every municipality, town and commune (UAT) that INS lists, from 1990, with INS's county and national totals.",
        Categories.Infrastructure, ["infrastructure", "utilities", "sewerage", "networks", "uat"],
        [
            new("GOS110A", null, new IndicatorDefinition(
                "sewer_network_km", "Public sewer network",
                "Total simple length of the sewers that collect and carry waste water and rain water, from the buildings' connection chambers to the discharge point into a natural receiver: service sewers and main and secondary collectors; pipes laid side by side on one street all count. Connections to buildings are not included (INS definition).",
                "km", Aggregation.Sum, 1, [])),
        ],
        [
            "Source: INS's statistical survey of water supply, sewerage, sanitation and heat distribution (survey 5601).",
            "INS lists only some municipalities in this matrix; the others have no value here (no row at all, which is not the same as a recorded 0).",
        ],
        FirstYear: 1990));

    /// <summary>All 36 SAN101B categories of health units (INS names in the option labels), ownership forms added up.</summary>
    public static TempoLocalityBuilder HealthUnits(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-health-units-uat",
        "Health units per municipality (UAT)",
        "Health units of every category INS counts (hospitals, family-doctor and dental practices, pharmacies, policlinics, laboratories and more) in every municipality, town and commune (UAT), public and private sector, from 1995, with INS's county and national totals.",
        Categories.Health, ["health", "hospitals", "family doctors", "pharmacies", "health units", "uat"],
        [
            San101("Spitale", "hospitals", "Hospitals",
                "Hospitals: health units with beds, with legal personality, that treat inpatients and outpatients. From 2022 INS also counts health centres with hospital beds as hospitals.", "hospitals"),
            San101("Unitati sanitare (inclusiv unitati asimilate spitalelor) numai cu internare de zi", "day_admission_units", "Units with day admission only",
                "Health units, including units assimilated to hospitals, with day admission only. From 2022 they include diagnosis and treatment centres, specialist medical centres and health centres that have only day beds."),
            San101("Ambulatorii de specialitate", "specialist_outpatient_units", "Specialist outpatient units",
                "Specialist outpatient units (ambulatorii de specialitate), with or without legal personality."),
            San101("Ambulatorii integrate spitalului", "hospital_outpatient_units", "Hospital-integrated outpatient units",
                "Outpatient units that are part of a hospital (ambulatorii integrate spitalului)."),
            San101("Policlinici", "policlinics", "Policlinics", "Policlinics: specialist outpatient care, public or private."),
            San101("Dispensare medicale", "medical_dispensaries", "Medical dispensaries", "Medical dispensaries (general and specialist outpatient care)."),
            San101("Centre de sanatate", "health_centres", "Health centres",
                "Health centres. Until 2021 including those with hospital beds; from 2022 outpatient health centres only."),
            San101("Centre de sanatate mintala", "mental_health_centres", "Mental health centres", "Mental health centres."),
            San101("Centre de sanatate multifunctionale", "multifunctional_health_centres", "Multifunctional health centres", "Multifunctional health centres."),
            San101("Sanatorii TBC", "tb_sanatoriums", "Tuberculosis sanatoriums", "Tuberculosis sanatoriums."),
            San101("Sanatorii balneare", "spa_sanatoriums", "Spa sanatoriums", "Spa (balneary) sanatoriums; from 2007 including neurosis and neuropsychiatric sanatoriums."),
            San101("Preventorii", "preventoriums", "Preventoriums", "Preventoriums: units with beds that prevent and fight tuberculosis in children and young people."),
            San101("Unitati medico-sociale", "medico_social_units", "Medico-social units", "Medico-social units: public units with beds, run by local authorities, giving care, medical and social services."),
            San101("Centre de diagnostic si tratament", "diagnosis_treatment_centres", "Diagnosis and treatment centres", "Diagnosis and treatment centres (specialist outpatient care)."),
            San101("Centre medicale de specialitate", "specialist_medical_centres", "Specialist medical centres", "Specialist medical centres (outpatient care, contracted with health insurance)."),
            San101("Centre de diagnostic si tratament cu paturi de spital", "diagnosis_treatment_centres_with_beds", "Diagnosis and treatment centres with hospital beds",
                "Diagnosis and treatment centres with hospital beds; from 2022 counted among the units with day admission only."),
            San101("Centre medicale de specialitate cu paturi de spital", "specialist_medical_centres_with_beds", "Specialist medical centres with hospital beds",
                "Specialist medical centres with hospital beds; from 2022 counted among the units with day admission only."),
            San101("Centre de dializa", "dialysis_centres", "Dialysis centres", "Dialysis centres."),
            San101("Puncte de lucru ale centrelor de dializa", "dialysis_centre_branches", "Dialysis centre branches", "Branches (puncte de lucru) of dialysis centres."),
            San101("Cabinete medicale de medicina generala", "general_medicine_practices", "General-medicine practices",
                "General-medicine practices, each led by a general practitioner. Practices inside other units are not included."),
            San101("Cabinete medicale scolare", "school_medical_practices", "School medical practices", "Medical practices in schools."),
            San101("Cabinete medicale studentesti", "student_medical_practices", "Student medical practices", "Medical practices in universities."),
            San101("Cabinete medicale de familie", "family_doctor_practices", "Family-doctor practices",
                "Family-doctor practices (cabinete medicale de familie), each led by a family doctor. Practices inside other units (policlinics, civil medical societies, diagnosis and treatment centres) are not included.", "practices"),
            San101("Societate medicala civila", "civil_medical_societies", "Civil medical societies", "Civil medical societies: practices set up by two or more doctors in association."),
            San101("Cabinete stomatologice", "dental_practices", "Dental practices",
                "Dental practices (cabinete stomatologice). Practices inside other units (policlinics, civil medical societies) are not included.", "practices"),
            San101("Societate stomatologica civila medicala", "civil_dental_societies", "Civil dental societies", "Civil dental societies (dentists in association)."),
            San101("Cabinete medicale de specialitate", "specialist_practices", "Specialist medical practices", "Specialist medical practices. Practices inside other units are not included."),
            San101("Societate civila medicala de specialitate", "civil_specialist_societies", "Civil specialist medical societies", "Civil specialist medical societies (specialists in association)."),
            San101("Farmacii", "pharmacies", "Pharmacies",
                "Pharmacies: companies that sell medicines and other medical supplies at retail (INS definition). Pharmacy points are counted separately.", "pharmacies"),
            San101("Puncte farmaceutice", "pharmacy_points", "Pharmacy points",
                "Pharmacy points (puncte farmaceutice): outlets that sell medicines at retail to the population, counted separately from pharmacies.", "pharmacy points"),
            San101("Depozite farmaceutice", "pharmaceutical_warehouses", "Pharmaceutical warehouses", "Pharmaceutical warehouses (depozite farmaceutice)."),
            San101("Crese", "creches", "Crèches", "Crèches (care for children up to 4 years). INS stopped surveying crèches in its health survey in 2014."),
            San101("Laboratoare medicale", "medical_laboratories", "Medical laboratories", "Medical laboratories; private only until 2005, public ones included from 2006."),
            San101("Laboratoare de tehnica dentara", "dental_laboratories", "Dental laboratories", "Dental technology laboratories; private only until 2005, public ones included from 2006."),
            San101("Centre de transfuzie", "blood_transfusion_centres", "Blood transfusion centres", "Blood transfusion centres (not the transfusion units inside hospitals)."),
            San101("Alte tipuri de cabinete medicale", "other_medical_practices", "Other medical practices", "Other types of medical practices."),
        ],
        [
            "INS counts health units where they are, so values show where care is offered, not where patients live.",
            "SAN101B gives each category by form of ownership (public, mixed, private) with no total; Locatrix adds the three forms up. INS's county and national rows are added up the same way. INS gives no total over all categories, and Locatrix does not add categories up.",
            "Until 2021 health centres with hospital beds were counted as health centres; from 2022 they are counted as hospitals, and centres with only day beds as units with day admission only: these series break between 2021 and 2022.",
            "INS has no locality data before 1995 (1990–1994 only by county, in SAN101A).",
        ],
        SumOver: ["Forme de proprietate"],
        FirstYear: 1995));

    /// <summary>All 17 SAN102C categories of beds (INS names in the option labels), ownership forms added up.</summary>
    public static TempoLocalityBuilder HospitalBeds(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-hospital-beds-uat",
        "Hospital and other health-unit beds per municipality (UAT)",
        "Beds in hospitals (continuous admission and day cases) and in the other health units with beds INS counts, in every municipality and town (UAT) that has such a unit, public and private sector, from 1990, with INS's county and national totals.",
        Categories.Health, ["health", "hospitals", "hospital beds", "uat"],
        [
            San102("In spitale, inclusiv in centre de sanatate cu paturi de spital - paturi pentru internare continua", "hospital_beds", "Hospital beds (continuous admission)",
                "Beds with an operating decision in hospitals (health centres with hospital beds included) for continuous admission: diagnosis, treatment, maternity and newborn care. Beds for accompanying persons are not included."),
            San102("In spitale, inclusiv in centre de sanatate cu paturi de spital - paturi pentru cazuri de zi", "hospital_day_beds", "Hospital beds for day cases",
                "Beds with an operating decision in hospitals (health centres with hospital beds included) for day cases."),
            San102("In unitati medico-sociale -  paturi pentru internare continua", "medico_social_beds", "Medico-social unit beds (continuous admission)", "Beds for continuous admission in medico-social units."),
            San102("In unitati medico-sociale - paturi pentru cazuri de zi", "medico_social_day_beds", "Medico-social unit beds for day cases", "Beds for day cases in medico-social units."),
            San102("In centre de diagnostic si tratament cu paturi de spital - paturi pentru cazuri  de zi", "diagnosis_treatment_centre_day_beds", "Diagnosis and treatment centre beds for day cases",
                "Day-case beds in diagnosis and treatment centres with hospital beds; from 2022 counted among the units with day admission only."),
            San102("In centre medicale de specialitate cu paturi de spital - paturi pentru cazuri de zi", "specialist_medical_centre_day_beds", "Specialist medical centre beds for day cases",
                "Day-case beds in specialist medical centres with hospital beds; from 2022 counted among the units with day admission only."),
            San102("In sanatorii TBC - paturi pentru internare continua", "tb_sanatorium_beds", "Tuberculosis sanatorium beds", "Beds for continuous admission in tuberculosis sanatoriums."),
            San102("In sanatorii balneare - paturi pentru internare continua", "spa_sanatorium_beds", "Spa sanatorium beds", "Beds for continuous admission in spa sanatoriums (from 2007 including neurosis and neuropsychiatric sanatoriums)."),
            San102("In preventorii - paturi pentru internare continua", "preventorium_beds", "Preventorium beds", "Beds for continuous admission in preventoriums."),
            San102("In centre de sanatate multifunctionale - paturi pentru cazuri de zi", "multifunctional_health_centre_day_beds", "Multifunctional health centre beds for day cases", "Day-case beds in multifunctional health centres."),
            San102("Centre de dializa - paturi aferente posturilor de dializa pentru cazuri de zi", "dialysis_centre_day_beds", "Dialysis centre beds for day cases",
                "Beds of the dialysis places in dialysis centres, for day cases (2018–2021 the outpatient places are included)."),
            San102("Puncte de lucru ale centrelor de dializa paturi aferente posturilor de dializa pentru cazuri de zi", "dialysis_branch_day_beds", "Dialysis branch beds for day cases",
                "Beds of the dialysis places in branches of dialysis centres, for day cases (2018–2021 the outpatient places are included)."),
            San102("Centre de dializa - paturi aferente posturilor de dializa pentru servicii ambulatorii", "dialysis_centre_outpatient_beds", "Dialysis centre beds for outpatient services",
                "Beds of the dialysis places in dialysis centres, for outpatient services (shown separately from 2022)."),
            San102("Puncte de lucru ale centrelor de dializa - paturi aferente posturilor de dializa pentru servicii ambulatorii", "dialysis_branch_outpatient_beds", "Dialysis branch beds for outpatient services",
                "Beds of the dialysis places in branches of dialysis centres, for outpatient services (shown separately from 2022)."),
            San102("In crese", "creche_beds", "Crèche beds", "Beds in crèches. INS stopped surveying crèches in its health survey in 2014."),
            San102("In case de nastere", "maternity_home_beds", "Maternity home beds", "Beds in maternity homes (case de naștere)."),
            San102("In unitati sanitare (inclusiv unitati asimilate spitalelor) numai cu internare de zi", "day_admission_unit_beds", "Beds in units with day admission only",
                "Beds in health units, including units assimilated to hospitals, with day admission only."),
        ],
        [
            "INS counts beds where the unit is, so towns with hospitals serve their surroundings; most communes have no unit with beds and are not listed by INS.",
            "SAN102C gives each category by form of ownership (public, private) with no total; Locatrix adds the two forms up. INS's county and national rows are added up the same way. INS gives no total over all categories, and Locatrix does not add categories up.",
            "Beds in units for people with disabilities and in residential units for the elderly are not included (INS methodology). From 2022 day-only units with hospital beds are counted in their own category, so those series break between 2021 and 2022.",
        ],
        SumOver: ["Forme de proprietate"],
        FirstYear: 1990));

    private static TempoIndicator San101(string option, string id, string name, string description, string unit = "units") =>
        new("SAN101B", option, new IndicatorDefinition(id, name, description, unit, Aggregation.Sum, 0, []));

    private static TempoIndicator San102(string option, string id, string name, string description) =>
        new("SAN102C", option, new IndicatorDefinition(id, name, description, "beds", Aggregation.Sum, 0, []));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var observations = new List<Observation>();
        var urls = new List<string>();
        var notes = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        var listed = new HashSet<string>(StringComparer.Ordinal);
        var firstYear = spec.FirstYear ?? FromYear;
        var published = new HashSet<string>(StringComparer.Ordinal);

        foreach (var group in spec.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
        {
            var code = group.Key;
            var matrix = await tempo.GetMatrixAsync(code, ct);
            var layout = Layout.Of(code, matrix, group.Any(i => i.Option is not null), spec.SumOver ?? []);
            var options = Options(code, layout, group.ToList());
            var prefix = layout.Prefix(options);
            var years = layout.Years.Options.Where(o => ParseYear(o.Label) >= firstYear).Select(o => o.Id).ToList();
            var unit = layout.Unit.Options.Select(o => o.Id).Take(1).ToList();
            var totalLocality = layout.Locality.Options.Single(o => NameNormalizer.Key(o.Label) == "TOTAL");

            urls.Add($"{TempoClient.BaseUrl}/matrix/{code}");
            notes.Add($"INS TEMPO matrix {code}: {matrix.MatrixName.Trim()}");
            updated = Later(updated, ToIsoDate(matrix.LastUpdate));

            var countyTotals = new Dictionary<(string Indicator, string Period), double>();
            foreach (var county in layout.County.Options.Where(o => NameNormalizer.Key(o.Label) != "TOTAL"))
            {
                var localities = layout.Locality.Options.Where(o => o.ParentId == county.Id && o.Id != totalLocality.Id).ToList();
                if (localities.Count == 0)
                {
                    context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"{code}: no localities listed for county '{county.Label.Trim()}'.", code);
                    continue;
                }

                var rows = new List<string[]>();
                foreach (var (chunkPrefix, chunkYears) in Chunks(prefix, layout.Category is not null, localities.Count + 1, years))
                {
                    var table = await tempo.QueryAsync(code, matrix,
                        [.. chunkPrefix, [county.Id], [totalLocality.Id, .. localities.Select(l => l.Id)], chunkYears, unit], ct);
                    retrievedAt = table.RetrievedAt > retrievedAt ? table.RetrievedAt : retrievedAt;
                    context.RowsRead += table.Rows.Count;
                    rows.AddRange(table.Rows);
                }

                var result = ReadCounty(Canonical(rows, prefix.Count, layout.Category is not null), localities.Select(l => l.Label).ToList(), options, context.Geography, $"{code} {county.Label.Trim()}", firstYear);
                foreach (var problem in result.Problems)
                {
                    if (problem.Warning)
                    {
                        context.Issues.Warning(problem.Code, problem.Message, $"{code} {county.Label.Trim()}");
                    }
                    else
                    {
                        context.Issues.Info(problem.Code, problem.Message, $"{code} {county.Label.Trim()}");
                    }
                }

                observations.AddRange(result.Observations);
                listed.UnionWith(result.ListedUats);
                foreach (var o in result.Observations.Where(o => o.GeoId == result.CountyId))
                {
                    countyTotals[(o.IndicatorId, o.Period)] = countyTotals.GetValueOrDefault((o.IndicatorId, o.Period)) + o.Value;
                }

                if (result.ZerosWritten > 0)
                {
                    context.Issues.Info("value.zero_from_total",
                        $"{result.ZerosWritten} locality-years with no TEMPO row written as 0 (the county total equals the sum of the rows returned).",
                        $"{code} {county.Label.Trim()}");
                }
            }

            var countyAll = layout.County.Options.Single(o => NameNormalizer.Key(o.Label) == "TOTAL");
            var nationalRows = new List<string[]>();
            foreach (var (chunkPrefix, chunkYears) in Chunks(prefix, layout.Category is not null, 1, years))
            {
                var national = await tempo.QueryAsync(code, matrix, [.. chunkPrefix, [countyAll.Id], [totalLocality.Id], chunkYears, unit], ct);
                context.RowsRead += national.Rows.Count;
                nationalRows.AddRange(national.Rows);
            }

            var optionsByKey = ByKey(options);
            foreach (var row in Canonical(nationalRows, prefix.Count, layout.Category is not null))
            {
                if (optionsByKey.TryGetValue(NameNormalizer.Key(row[0]), out var indicator) && ParseValue(row[^1]) is { } value && ParseYear(row[3]) is var year && year >= firstYear)
                {
                    published.Add(indicator);
                    var period = Periods.Annual(year);
                    observations.Add(new Observation(indicator, context.Geography.CountryCode, period, value));
                    var sum = countyTotals.GetValueOrDefault((indicator, period));
                    if (Math.Abs(sum - value) > 0.5)
                    {
                        context.Issues.Warning(IssueCodes.ValueInvalid,
                            $"{code} {period}: the national total ({value.ToString(CultureInfo.InvariantCulture)}) differs from the sum of the county totals ({sum.ToString(CultureInfo.InvariantCulture)}).", code);
                    }
                }
            }
        }

        foreach (var indicator in spec.Indicators.Where(i => !published.Contains(i.Definition.Id)))
        {
            context.Issues.Info("source.no_values",
                $"{indicator.Matrix}: INS gives no national value for '{indicator.Option ?? indicator.Definition.Name}' in {firstYear}–latest; the indicator has no values.");
        }

        var unlisted = context.Geography.AtLevel(GeoLevels.Lau).Where(e => !listed.Contains(e.Id)).Select(e => e.Name).ToList();
        if (unlisted.Count > 0)
        {
            context.Issues.Info("source.not_listed",
                $"{unlisted.Count} UATs are not listed by INS in this matrix and have no value: {string.Join(", ", unlisted.Take(20))}{(unlisted.Count > 20 ? ", …" : "")}");
        }

        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [SourceRegistry.InsTempo.Id, SourceRegistry.InsSiruta.Id], TemporalResolution.Annual, "Annual",
            spec.Indicators.Select(i => i.Definition).ToList(), urls, retrievedAt, updated,
            [
                .. notes,
                .. spec.Notes,
                "UATs are joined by the SIRUTA code in TEMPO's locality labels. County and national values are INS's own totals.",
                "TEMPO leaves zero values out of its tables. A municipality INS lists but gives no value for is shown as 0 when its county's total equals the sum of the values given (checked for every county and year).",
                .. firstYear < FromYear
                    ? [$"Before {FromYear} such a 0 is shown only from the first year INS gives the municipality a value in this matrix, because municipalities created later have no rows for the years before they existed."]
                    : Array.Empty<string>(),
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <param name="Warning">False for facts worth recording that do not affect any published value.</param>
    public sealed record Problem(string Code, string Message, bool Warning = true);

    public sealed record CountyResult(
        string? CountyId, IReadOnlyList<Observation> Observations, IReadOnlyCollection<string> ListedUats, int ZerosWritten, IReadOnlyList<Problem> Problems);

    /// <summary>
    /// Reads one county's pivot rows (category, county, locality, year, unit, value): the county's TOTAL row and its
    /// localities. <paramref name="listedLocalities"/> are the locality labels the matrix lists for the county;
    /// <paramref name="indicatorByOption"/> maps the category label to the indicator id.
    /// </summary>
    public static CountyResult ReadCounty(
        IReadOnlyList<string[]> rows, IReadOnlyList<string> listedLocalities, IReadOnlyDictionary<string, string> indicatorByOption,
        GeographyReference geography, string context, int fromYear = FromYear)
    {
        var problems = new List<Problem>();
        var indicatorByKey = ByKey(indicatorByOption);
        var uats = new Dictionary<string, string>(StringComparer.Ordinal); // locality label → UAT id
        var unmatched = new List<string>();
        foreach (var label in listedLocalities.Select(l => l.Trim()))
        {
            var match = SirutaPrefix().Match(label);
            var entity = match.Success ? geography.Matcher.BySiruta(match.Groups[1].Value) : null;
            if (entity?.Level != GeoLevels.Lau)
            {
                unmatched.Add(label);
                continue;
            }

            if (uats.ContainsValue(entity.Id))
            {
                problems.Add(new(IssueCodes.DuplicateObservation, $"Locality '{label}' is a second TEMPO locality for {entity.Id}; left out."));
                continue;
            }

            uats[label] = entity.Id;
        }

        var parents = uats.Values.Select(id => geography.Matcher.ById(id)?.ParentId).Where(p => p is not null).Distinct(StringComparer.Ordinal).ToList();
        if (parents.Count != 1)
        {
            problems.Add(new(IssueCodes.GeoAmbiguous, $"The localities of {context} belong to {parents.Count} counties ({string.Join(", ", parents)}); county total not published."));
        }

        var countyId = parents.Count == 1 ? parents[0] : null;
        var observations = new List<Observation>();
        var totals = new Dictionary<(string, int), double>();
        var given = new Dictionary<(string, int), (double Sum, HashSet<string> Uats)>();
        var firstRow = new Dictionary<string, int>(StringComparer.Ordinal); // UAT → first year with a row (any indicator)
        foreach (var row in rows)
        {
            if (row.Length < 6 || !indicatorByKey.TryGetValue(NameNormalizer.Key(row[0]), out var indicator))
            {
                continue;
            }

            var year = ParseYear(row[3]);
            if (year < fromYear)
            {
                continue;
            }

            if (ParseValue(row[^1]) is not { } value)
            {
                problems.Add(new(IssueCodes.ValueInvalid, $"Invalid value '{row[^1]}' for '{row[2]}' ({row[3]})."));
                continue;
            }

            var locality = row[2].Trim();
            if (NameNormalizer.Key(locality) == "TOTAL")
            {
                totals[(indicator, year)] = value;
                if (countyId is not null)
                {
                    observations.Add(new Observation(indicator, countyId, Periods.Annual(year), value));
                }

                continue;
            }

            var (sum, seen) = given.TryGetValue((indicator, year), out var g) ? g : (0, new HashSet<string>(StringComparer.Ordinal));
            given[(indicator, year)] = (sum + value, seen);
            if (uats.TryGetValue(locality, out var uat))
            {
                seen.Add(uat);
                firstRow[uat] = Math.Min(firstRow.GetValueOrDefault(uat, int.MaxValue), year);
                observations.Add(new Observation(indicator, uat, Periods.Annual(year), value));
            }
            else if (!listedLocalities.Any(l => l.Trim() == locality))
            {
                problems.Add(new(IssueCodes.GeoUnmatched, $"Locality '{locality}' is not listed for the county in the matrix metadata."));
            }
        }

        var zeros = 0;
        foreach (var ((indicator, year), total) in totals)
        {
            var (sum, seen) = given.TryGetValue((indicator, year), out var g) ? g : (0, new HashSet<string>(StringComparer.Ordinal));
            if (Math.Abs(sum - total) > 0.5)
            {
                problems.Add(new(IssueCodes.ValueInvalid,
                    $"{indicator} {year}: the county total ({total.ToString(CultureInfo.InvariantCulture)}) differs from the sum of its localities ({sum.ToString(CultureInfo.InvariantCulture)}); localities without a row are left without a value."));
                continue;
            }

            // Before FromYear a UAT may not have existed yet (created later, its area counted elsewhere): 0 only from its
            // first row in the matrix. From FromYear on, every listed UAT existed (SIRUTA edition of the build).
            foreach (var uat in uats.Values.Where(u => !seen.Contains(u) && (year >= FromYear || firstRow.GetValueOrDefault(u, int.MaxValue) <= year)))
            {
                observations.Add(new Observation(indicator, uat, Periods.Annual(year), 0));
                zeros++;
            }
        }

        // A locality INS still lists but that is no UAT today (e.g. a former commune) matters only if it has values.
        foreach (var label in unmatched)
        {
            var years = rows.Where(r => r.Length >= 6 && r[2].Trim() == label && ParseYear(r[3]) >= fromYear).Select(r => r[3].Trim()).Distinct().ToList();
            problems.Add(years.Count > 0
                ? new(IssueCodes.GeoUnmatched, $"Locality '{label}' has no matching UAT in the SIRUTA edition; its values ({string.Join(", ", years)}) are left out (they stay in the county total).")
                : new(IssueCodes.GeoUnmatched, $"Locality '{label}' is listed by INS but is not a UAT in the SIRUTA edition; it has no values since {fromYear}.", Warning: false));
        }

        foreach (var key in given.Keys.Where(k => !totals.ContainsKey(k)))
        {
            problems.Add(new(IssueCodes.SourceMissingPeriod, $"{key.Item1} {key.Item2}: locality values but no county total; localities without a row are left without a value."));
        }

        return new CountyResult(countyId, observations, uats.Values.ToHashSet(StringComparer.Ordinal), zeros, problems);
    }

    /// <summary>
    /// Rows of a pivot whose first <paramref name="prefixColumns"/> columns are the category and the extra dimensions,
    /// rewritten as (category, county, locality, year, unit, value): extra dimensions are added up (the pivot leaves
    /// zeros out, so a missing option adds nothing). A sum with an invalid part is passed on as that invalid text, so
    /// <see cref="ReadCounty"/> reports it. Without a category the first column is "".
    /// </summary>
    public static IReadOnlyList<string[]> Canonical(IReadOnlyList<string[]> rows, int prefixColumns, bool hasCategory)
    {
        var extras = prefixColumns - (hasCategory ? 1 : 0);
        if (extras == 0 && hasCategory)
        {
            return rows;
        }

        var sums = new Dictionary<string, (string[] Row, double Sum, string? Invalid)>(StringComparer.Ordinal);
        var order = new List<string>();
        foreach (var row in rows.Where(r => r.Length == prefixColumns + 5))
        {
            var category = hasCategory ? row[0].Trim() : "";
            var rest = row.Skip(prefixColumns).Select(c => c.Trim()).ToArray(); // county, locality, year, unit, value
            var key = string.Join('\u001f', [category, .. rest[..4]]);
            if (!sums.TryGetValue(key, out var acc))
            {
                order.Add(key);
                acc = ([category, .. rest[..4], ""], 0, null);
            }

            sums[key] = ParseValue(rest[4]) is { } value ? acc with { Sum = acc.Sum + value } : acc with { Invalid = acc.Invalid ?? rest[4] };
        }

        return order.Select(k =>
        {
            var (row, sum, invalid) = sums[k];
            row[^1] = invalid ?? sum.ToString("R", CultureInfo.InvariantCulture);
            return row;
        }).ToList();
    }

    /// <summary>
    /// Splits one selection (categories and extra dimensions in <paramref name="prefix"/>, <paramref name="places"/>
    /// locality options, <paramref name="years"/>) into queries of at most <paramref name="maxCells"/> cells: by
    /// category first, then by year. A selection that fits is returned unchanged, as one query.
    /// </summary>
    public static IEnumerable<(List<IReadOnlyList<int>> Prefix, List<int> Years)> Chunks(
        IReadOnlyList<IReadOnlyList<int>> prefix, bool hasCategory, int places, IReadOnlyList<int> years, int maxCells = MaxCells)
    {
        var extras = prefix.Skip(hasCategory ? 1 : 0).ToList();
        var perYear = (long)places * extras.Aggregate(1L, (n, ids) => n * ids.Count);
        var perCategory = perYear * years.Count;
        var categoriesPerQuery = perCategory <= maxCells ? (int)Math.Max(1, maxCells / Math.Max(1, perCategory)) : 1;
        var yearsPerQuery = perCategory <= maxCells ? years.Count : (int)Math.Max(1, maxCells / Math.Max(1, perYear));
        var categoryChunks = hasCategory ? prefix[0].Chunk(categoriesPerQuery).Select(c => new List<IReadOnlyList<int>> { c }) : [[]];
        foreach (var categories in categoryChunks)
        {
            foreach (var chunk in years.Chunk(Math.Max(1, yearsPerQuery)))
            {
                yield return ([.. categories, .. extras], [.. chunk]);
            }
        }
    }

    /// <summary>
    /// Category labels compared by <see cref="NameNormalizer.Key"/>: the pivot writes a comma inside a label as a space
    /// ("In spitale  inclusiv in centre …" for the metadata's "In spitale, inclusiv in centre …", SAN102C, 2026-12-03).
    /// </summary>
    private static Dictionary<string, string> ByKey(IReadOnlyDictionary<string, string> indicatorByOption) =>
        indicatorByOption.ToDictionary(kv => NameNormalizer.Key(kv.Key), kv => kv.Value, StringComparer.Ordinal);

    /// <summary>Category option label → indicator id; "" → the indicator of a matrix without a category dimension.</summary>
    private static Dictionary<string, string> Options(string code, Layout layout, List<TempoIndicator> indicators)
    {
        if (layout.Category is null)
        {
            return indicators.Count == 1
                ? new Dictionary<string, string>(StringComparer.Ordinal) { [""] = indicators[0].Definition.Id }
                : throw new InvalidDataException($"{code} has no category dimension, so it holds one indicator; the spec asks for {indicators.Count}.");
        }

        return indicators.ToDictionary(
            i => layout.Category.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == NameNormalizer.Key(i.Option))?.Label.Trim()
                 ?? throw new InvalidDataException($"{code}: option '{i.Option}' not found in '{layout.Category.Label.Trim()}'."),
            i => i.Definition.Id,
            StringComparer.Ordinal);
    }

    /// <summary>
    /// The dimensions of a "by [category,] [other dimensions,] county and locality" matrix, checked by name: the last
    /// four are county, locality, year and unit; before them an optional category and extra dimensions.
    /// </summary>
    private sealed record Layout(
        TempoDimension? Category, IReadOnlyList<(TempoDimension Dimension, IReadOnlyList<int> Ids)> Extras,
        TempoDimension County, TempoDimension Locality, TempoDimension Years, TempoDimension Unit)
    {
        public static Layout Of(string code, TempoMatrix matrix, bool hasCategory, IReadOnlyList<string> sumOver)
        {
            var dims = matrix.Dimensions;
            var county = dims.ToList().FindIndex(d => NameNormalizer.Key(d.Label).StartsWith("JUDETE", StringComparison.Ordinal));
            if (county < (hasCategory ? 1 : 0) || county != dims.Count - 4)
            {
                throw new InvalidDataException(
                    $"{code}: expected [category,] [other dimensions,] county, locality, year, unit; found {string.Join(", ", dims.Select(d => d.Label.Trim()))}.");
            }

            TempoDimension Expect(int index, params string[] keywords) =>
                keywords.Any(k => NameNormalizer.Key(dims[index].Label).StartsWith(k, StringComparison.Ordinal))
                    ? dims[index]
                    : throw new InvalidDataException($"{code}: dimension {index + 1} is '{dims[index].Label.Trim()}', expected '{keywords[0]}'.");

            var extras = new List<(TempoDimension, IReadOnlyList<int>)>();
            foreach (var dim in dims.Take(county).Skip(hasCategory ? 1 : 0))
            {
                var total = dim.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == "TOTAL");
                if (total is not null)
                {
                    extras.Add((dim, [total.Id]));
                }
                else if (sumOver.Any(s => NameNormalizer.Key(s) == NameNormalizer.Key(dim.Label)))
                {
                    extras.Add((dim, dim.Options.Select(o => o.Id).ToList()));
                }
                else
                {
                    throw new InvalidDataException($"{code}: dimension '{dim.Label.Trim()}' has no Total option and is not one the spec adds up.");
                }
            }

            return new Layout(hasCategory ? dims[0] : null, extras,
                dims[county], Expect(county + 1, "LOCALITATI"), Expect(county + 2, "ANI"), Expect(county + 3, "UM", "UNITATI DE MASURA"));
        }

        /// <summary>The selection of every dimension before the county: the indicators' categories, then the extras.</summary>
        public List<IReadOnlyList<int>> Prefix(Dictionary<string, string> options) =>
        [
            .. Category is null ? [] : new[] { (IReadOnlyList<int>)Category.Options.Where(o => options.ContainsKey(o.Label.Trim())).Select(o => o.Id).ToList() },
            .. Extras.Select(e => e.Ids),
        ];
    }

    public static double? ParseValue(string text) =>
        double.TryParse(text.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var v) && v >= 0 ? v : null;

    public static int ParseYear(string label) =>
        YearRegex().Match(label) is { Success: true } m ? int.Parse(m.Value, CultureInfo.InvariantCulture) : -1;

    private static string? Later(string? a, string? b) => string.CompareOrdinal(a, b) >= 0 ? a : b;

    private static string? ToIsoDate(string? ddMMyyyy) =>
        DateOnly.TryParseExact(ddMMyyyy, "dd-MM-yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : ddMMyyyy;

    [GeneratedRegex(@"^(\d+)\s")]
    private static partial Regex SirutaPrefix();

    [GeneratedRegex(@"\b(19|20)\d{2}\b")]
    private static partial Regex YearRegex();
}
