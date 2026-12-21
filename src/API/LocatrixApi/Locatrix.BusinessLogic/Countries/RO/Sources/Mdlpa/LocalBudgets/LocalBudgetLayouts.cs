using System.Globalization;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>Which part of the Ministry's table a line belongs to.</summary>
public enum BudgetGroup
{
    Revenue,
    Title,
    Chapter,

    /// <summary>A column that is not an amount of the budget (the 1999 population column): read, checked, not published.</summary>
    NotBudget,
}

/// <summary>
/// One line (column) of the Ministry's table, as published. Lines of the budget classification in force since 2006
/// (Ordinul MFP 1954/2005) keep one id across the years when their code and heading stay the same; lines of the older
/// classification (1999–2005) and the "other …" columns, whose content depends on which lines the table lists, have ids
/// of their own per table layout, so no older column is published as a 2024 line it may not equal.
/// </summary>
/// <param name="Words">Words the column heading must contain (";" separates required words, "|" alternatives).</param>
/// <param name="Within">The line is a "din care" (of which) part of own revenue, not added to total revenue.</param>
public sealed record BudgetLine(string Id, BudgetGroup Group, string Name, string Heading, string? Code, string Words, bool Within = false);

/// <summary>The columns of the table in one or more years, left to right, from total revenue on.</summary>
public sealed record BudgetLayout(string Name, IReadOnlyList<string> Years, IReadOnlyList<BudgetLine> Columns)
{
    public int IndexOf(string lineId)
    {
        for (var i = 0; i < Columns.Count; i++)
        {
            if (Columns[i].Id == lineId)
            {
                return i;
            }
        }

        return -1;
    }

    public bool Has(string lineId) => IndexOf(lineId) >= 0;

    /// <summary>Years before 2006 use the old budget classification and are published in their own datasets.</summary>
    public bool OldClassification => Years.All(y => string.CompareOrdinal(y, "2006") < 0);
}

/// <summary>Every line of the Ministry's local budget tables 1999–2025 and the column layout of each year.</summary>
public static class LocalBudgetLayouts
{
    // ---- Lines of both classifications (same heading every year) ----
    public static readonly BudgetLine Revenue = new("revenue", BudgetGroup.Revenue, "Total revenue", "Venituri totale", "00.01.02 (00.01 before 2006)", "VENITURI;TOTALE");
    public static readonly BudgetLine OwnRevenue = new("own_revenue", BudgetGroup.Revenue, "Own revenue (venituri proprii)", "Venituri proprii – total", "48.02 (49.90 in 2023–2025)", "VENITURI PROPRII");
    public static readonly BudgetLine Expenditure = new("expenditure", BudgetGroup.Title, "Total expenditure", "Cheltuieli totale", "50.02", "CHELTUIELI|CHELT;TOTALE");
    public static readonly BudgetLine Personnel = new("personnel", BudgetGroup.Title, "Personnel expenditure", "Cheltuieli de personal", "title 10", "DE PERSONAL");
    public static readonly BudgetLine Capital = new("capital", BudgetGroup.Title, "Capital expenditure", "Cheltuieli de capital", "title 70", "DE CAPITAL");

    // ---- Revenue, classification since 2006 ----
    private static readonly BudgetLine IncomeTaxShares = new("income_tax_shares", BudgetGroup.Revenue, "Shares of personal income tax (cote defalcate)", "Cote defalcate din impozitul pe venit", "04.02.01", "COTE DEFALCATE DIN IMPOZITUL PE VENIT", Within: true);
    private static readonly BudgetLine IncomeTaxEqualisation = new("income_tax_equalisation", BudgetGroup.Revenue, "Income-tax amounts allocated for equalising local budgets", "Sume alocate din cotele defalcate din impozitul pe venit pentru echilibrarea bugetelor locale (2006: sume alocate de consiliul județean pentru echilibrarea bugetelor locale)", "04.02.04", "ECHILIBRAREA BUGETELOR LOCALE", Within: true);
    private static readonly BudgetLine CountyFund = new("county_fund", BudgetGroup.Revenue, "Amounts from the county council's fund", "Sume repartizate din Fondul la dispoziția consiliului județean", "04.02.05", "FONDUL LA DISPOZITIA", Within: true);
    private static readonly BudgetLine PerformingArts = new("performing_arts_amounts", BudgetGroup.Revenue, "Amounts for performing-arts institutions", "Sume repartizate pentru finanțarea instituțiilor de spectacole și concerte", "04.02.06", "SPECTACOLE", Within: true);
    private static readonly BudgetLine IlfovAmounts = new("ilfov_county_amounts", BudgetGroup.Revenue, "Amounts allocated by Ilfov County Council", "Sume repartizate Cons. Jud. Ilfov", "04.02.07", "ILFOV", Within: true);
    private static readonly BudgetLine VatCounty = new("vat_county_decentralised", BudgetGroup.Revenue, "VAT amounts for decentralised county expenditure", "Sume defalcate din TVA pentru finanțarea cheltuielilor descentralizate la nivelul județelor", "11.02.01", "DESCENTRALIZATE LA NIVELUL JUDETELOR");
    private static readonly BudgetLine VatLocal = new("vat_local_decentralised", BudgetGroup.Revenue, "VAT amounts for decentralised municipal expenditure", "Sume defalcate din TVA pentru finanțarea cheltuielilor descentralizate la nivelul comunelor, orașelor, municipiilor, sectoarelor și Municipiului București", "11.02.02", "DESCENTRALIZATE LA NIVELUL COMUNELOR");
    private static readonly BudgetLine VatHeatingSubsidy2006 = new("vat_heating_subsidy_2006", BudgetGroup.Revenue, "VAT amounts for subsidising heat supplied to households (2006)", "Sume defalcate din TVA pentru subvenționarea energiei termice livrate populației", "11.02.03", "ENERGIEI TERMICE LIVRATE POPULATIEI");
    private static readonly BudgetLine VatHeatingSystems = new("vat_heating_systems_2006_2008", BudgetGroup.Revenue, "VAT amounts for district heating systems (2006–2008)", "Sume defalcate din TVA pentru sistemele centralizate de producere și distribuție a energiei termice", "11.02.04", "SISTEMELE CENTRALIZATE");
    private static readonly BudgetLine VatRoads = new("vat_roads", BudgetGroup.Revenue, "VAT amounts for roads", "Sume defalcate din TVA pentru drumuri", "11.02.05", "TVA PENTRU DRUMURI");
    private static readonly BudgetLine VatEqualisation = new("vat_equalisation", BudgetGroup.Revenue, "VAT amounts for equalising local budgets", "Sume defalcate din TVA pentru echilibrarea bugetelor locale", "11.02.06", "TVA PENTRU ECHILIBRAREA");
    private static readonly BudgetLine VatRural = new("vat_rural_infrastructure", BudgetGroup.Revenue, "VAT amounts for the rural infrastructure programme", "Sume defalcate din TVA pentru finanțarea programului de dezvoltare a infrastructurii (și a bazelor sportive) din spațiul rural", "11.02.07", "SPATIUL RURAL");
    private static readonly BudgetLine VatPrivateEducation = new("vat_private_education", BudgetGroup.Revenue, "VAT amounts for accredited private or denominational education", "Sume defalcate din TVA pentru finanțarea învățământului particular sau confesional acreditat", "11.02.09", "INVATAMANTULUI PARTICULAR");
    private static readonly BudgetLine VoluntaryTransfers = new("voluntary_transfers", BudgetGroup.Revenue, "Voluntary transfers other than subsidies", "Transferuri voluntare, altele decât subvențiile", "37.02", "TRANSFERURI VOLUNTARE");
    private static readonly BudgetLine AssetSales = new("asset_sales", BudgetGroup.Revenue, "Revenue from selling assets", "Venituri din valorificarea unor bunuri", "39.02", "VALORIFICAREA UNOR BUNURI", Within: true);
    private static readonly BudgetLine StateSubsidies = new("state_subsidies", BudgetGroup.Revenue, "Subsidies from the state budget", "Subvenții de la bugetul de stat (2007–2022: Subvenții)", "42.02", "SUBVENTII");
    private static readonly BudgetLine OtherAdminSubsidies = new("other_administration_subsidies", BudgetGroup.Revenue, "Subsidies from other administrations", "Subvenții de la alte administrații", "43.02", "ALTE ADMINISTRATII");
    private static readonly BudgetLine EuPayments = new("eu_amounts", BudgetGroup.Revenue, "Amounts received from the EU or other donors for payments made and pre-financing", "Sume primite de la UE/alți donatori în contul plăților efectuate și prefinanțări", "45.02", "SUME PRIMITE DE LA UE");
    private static readonly BudgetLine EuOther = new("eu_other_amounts", BudgetGroup.Revenue, "Other amounts received from the EU", "Alte sume primite de la UE", "46.02", "ALTE SUME PRIMITE DE LA UE");
    private static readonly BudgetLine Eu20142020 = new("eu_amounts_2014_2020", BudgetGroup.Revenue, "Amounts received from the EU or other donors, 2014–2020 financial framework", "Sume primite de la UE/alți donatori în contul plăților efectuate și prefinanțări aferente cadrului financiar 2014-2020", "48.02", "2014 2020");
    private static readonly BudgetLine OtherRevenue2006 = Other("other_revenue_2006", BudgetGroup.Revenue, "2006");
    private static readonly BudgetLine OtherRevenue2007 = Other("other_revenue_2007_2008", BudgetGroup.Revenue, "2007–2008");
    private static readonly BudgetLine OtherRevenue2009 = Other("other_revenue_2009_2010", BudgetGroup.Revenue, "2009–2010");
    private static readonly BudgetLine OtherRevenue2011 = Other("other_revenue_2011_2014", BudgetGroup.Revenue, "2011–2014");
    private static readonly BudgetLine OtherRevenue2015 = Other("other_revenue_2015", BudgetGroup.Revenue, "2015");
    private static readonly BudgetLine OtherRevenue2016 = Other("other_revenue_2016_2022", BudgetGroup.Revenue, "2016–2022");

    // 2023 lists the same lines outside own revenue as 2024 and 2025 (2024 adds 04.02.07 within own revenue), so "other revenue" is one line.
    private static readonly BudgetLine OtherRevenue2024 = Other("other_revenue", BudgetGroup.Revenue, "2023–2025");

    // The 2015 table has one EU column headed as 45.02 but coded "45.02+48.02": the 2014–2020 framework's amounts are in it.
    private static readonly BudgetLine Eu2015 = new("eu_amounts_incl_2014_2020_2015", BudgetGroup.Revenue, "Amounts received from the EU or other donors, the 2014–2020 financial framework included (2015 table)", "Sume primite de la UE/alți donatori în contul plăților efectuate și prefinanțări", "45.02 + 48.02", "SUME PRIMITE DE LA UE");

    // ---- Expenditure by economic title, classification since 2006 ----
    private static readonly BudgetLine GoodsServices = new("goods_services", BudgetGroup.Title, "Goods and services", "Bunuri și servicii", "title 20", "BUNURI SI SERVICII");
    internal static readonly BudgetLine Interest = new("interest", BudgetGroup.Title, "Interest", "Dobânzi", "title 30", "DOBANZI");
    private static readonly BudgetLine Subsidies = new("subsidies", BudgetGroup.Title, "Subsidies", "Subvenții", "title 40", "SUBVENTII");
    private static readonly BudgetLine TransfersPublic = new("transfers_public_administration", BudgetGroup.Title, "Transfers between public administration units", "Transferuri între unități ale administrației publice", "title 51", "TRANSFERURI INTRE UNITATI");
    private static readonly BudgetLine OtherTransfers = new("other_transfers", BudgetGroup.Title, "Other transfers", "Alte transferuri", "title 55", "ALTE TRANSFERURI");
    private static readonly BudgetLine EuProjects = new("eu_projects", BudgetGroup.Title, "Projects with non-reimbursable external (EU) funds", "Proiecte cu finanțare din fonduri externe nerambursabile", "title 56", "FONDURI EXTERNE NERAMB");
    private static readonly BudgetLine SocialAssistance = new("social_assistance", BudgetGroup.Title, "Social assistance", "Asistență socială", "title 57", "ASISTENTA SOCIALA");
    private static readonly BudgetLine EuProjects20142020 = new("eu_projects_2014_2020", BudgetGroup.Title, "Projects with non-reimbursable external funds, 2014–2020 financial framework", "Proiecte cu finanțare din fonduri externe nerambursabile aferente cadrului financiar 2014-2020", "title 58", "FONDURI EXTERNE NERAMB;2014 2020");
    private static readonly BudgetLine OtherExpenditure = new("other_expenditure", BudgetGroup.Title, "Other expenditure (title 59)", "Alte cheltuieli", "title 59", "ALTE CHELTUIELI");
    private static readonly BudgetLine PnrrGrant = new("pnrr_grant_projects", BudgetGroup.Title, "PNRR projects, grant component", "Proiecte cu finanțare din sumele reprezentând asistența financiară nerambursabilă aferentă PNRR", "title 60", "PNRR; 60");
    private static readonly BudgetLine PnrrLoan = new("pnrr_loan_projects", BudgetGroup.Title, "PNRR projects, loan component", "Proiecte cu finanțare din sumele aferente componentei de împrumut a PNRR", "title 61", "PNRR|PNNR; 61");
    private static readonly BudgetLine FinancialOperations = new("financial_operations", BudgetGroup.Title, "Financial operations", "Operațiuni financiare", "title 79", "FINANCIARE");
    private static readonly BudgetLine Recovered = new("recovered_payments", BudgetGroup.Title, "Payments of earlier years recovered in the year (negative)", "Plăți efectuate în anii precedenți și recuperate în anul curent", "title 84 (85 in 2023–2025)", "RECUPERATE");
    private static readonly BudgetLine OtherExpenditure2006 = new("other_expenditure_2006_2008", BudgetGroup.Title, "Other expenditure (2006–2008 table)", "Alte cheltuieli", null, "ALTE CHELTUIELI");

    // ---- Expenditure by functional part and chapter, classification since 2006 ----
    private static readonly BudgetLine GeneralServices = new("general_public_services", BudgetGroup.Chapter, "General public services", "Servicii publice generale", "50.02", "SERVICII PUBLICE GENERALE");
    private static readonly BudgetLine Defence = new("defence_public_order", BudgetGroup.Chapter, "Defence, public order and national security", "Apărare, ordine publică și siguranță națională", "59.02", "APARARE");
    private static readonly BudgetLine Education = new("education", BudgetGroup.Chapter, "Education", "Învățământ", "65.02", "INVATAMANT|INVATAMINT");
    private static readonly BudgetLine Health = new("health", BudgetGroup.Chapter, "Health", "Sănătate", "66.02", "SANATATE");
    private static readonly BudgetLine Culture = new("culture_recreation_religion", BudgetGroup.Chapter, "Culture, recreation and religion", "Cultură, recreere și religie", "67.02", "CULTURA");
    private static readonly BudgetLine SocialInsurance = new("social_insurance_assistance", BudgetGroup.Chapter, "Social insurance and assistance", "Asigurări și asistență socială", "68.02", "ASIGURARI SI ASISTENTA SOCIALA");
    private static readonly BudgetLine HousingEnvironment = new("services_housing_environment_2006_2010", BudgetGroup.Chapter, "Public services and development, housing, environment and water (2006–2010)", "Servicii și dezvoltare publică, locuințe, mediu și ape", "69.02", "SERVICII SI DEZVOLTARE PUBLICA;MEDIU");
    private static readonly BudgetLine Housing = new("services_housing", BudgetGroup.Chapter, "Public services and development, housing", "Servicii și dezvoltare publică, locuințe (headed \"…, mediu și ape\" in 2013–2015 and 2023–2024, beside a separate environment chapter; \"Locuințe, servicii și dezvoltare publică\" in 2016–2022 and 2025)", "70.02 (69.02 in 2015)", "SERVICII SI DEZVOLTARE PUBLICA");
    private static readonly BudgetLine Environment = new("environmental_protection", BudgetGroup.Chapter, "Environmental protection", "Protecția mediului", "74.02", "PROTECTIA MEDIULUI");
    private static readonly BudgetLine EconomicActions2006 = new("economic_actions_2006", BudgetGroup.Chapter, "Economic actions (2006)", "Acțiuni economice", "79.02", "ACTIUNI ECONOMICE");
    private static readonly BudgetLine GeneralEconomic = new("general_economic_affairs", BudgetGroup.Chapter, "General economic, commercial and labour affairs", "Acțiuni generale economice, comerciale și de muncă", "80.02", "ACTIUNI GENERALE ECONOMICE");
    private static readonly BudgetLine Fuel = new("fuel_energy", BudgetGroup.Chapter, "Fuel and energy", "Combustibili și energie", "81.02", "COMBUSTIBIL");
    private static readonly BudgetLine Agriculture = new("agriculture", BudgetGroup.Chapter, "Agriculture, forestry, fishing and hunting", "Agricultură, silvicultură, piscicultură și vânătoare", "83.02", "AGRICULTURA");
    private static readonly BudgetLine Transport = new("transport", BudgetGroup.Chapter, "Transport", "Transporturi", "84.02", "TRANSPORTURI");
    private static readonly BudgetLine OtherEconomic = new("other_economic_affairs", BudgetGroup.Chapter, "Other economic affairs", "Alte acțiuni economice", "87.02", "ALTE ACTIUNI ECONOMICE");
    private static readonly BudgetLine OtherChapters2006 = Other("other_chapters_2006", BudgetGroup.Chapter, "2006");
    private static readonly BudgetLine OtherChapters2007 = Other("other_chapters_2007_2010", BudgetGroup.Chapter, "2007–2010");
    private static readonly BudgetLine OtherChapters2011 = Other("other_chapters_2011_2014", BudgetGroup.Chapter, "2011–2014");
    private static readonly BudgetLine OtherChapters2015 = Other("other_chapters_2015_2022", BudgetGroup.Chapter, "2015–2022");

    // ---- Old classification (1999–2005) ----
    private static readonly BudgetLine OwnRevenueOld = new("own_revenue_1999_2003", BudgetGroup.Revenue, "Own revenue, 1999–2003 table (without the income-tax and wage-tax shares)", "Venituri proprii", "48.02", "VENITURI PROPRII");
    private static readonly BudgetLine WageTaxShares1999 = new("wage_tax_shares_1999", BudgetGroup.Revenue, "Shares of wage tax (1999)", "Cote defalcate din impozitul pe salarii", null, "COTE;SALARII");
    private static readonly BudgetLine WageTaxAmounts1999 = new("wage_tax_amounts_1999", BudgetGroup.Revenue, "Amounts from wage tax (1999)", "Sume defalcate din impozitul pe salarii", null, "SUME DEFALCATE;SALARII");
    private static readonly BudgetLine Heating1999 = new("heating_amounts_1999", BudgetGroup.Revenue, "Amounts for heat supply (1999)", "Sume defalcate pentru energie termică", null, "ENERGIE TERMICA");
    private static readonly BudgetLine Arrears1999 = new("arrears_subsidies_1999", BudgetGroup.Revenue, "Subsidies for settling arrears (1999)", "Subvenții pentru stingerea obligațiilor", null, "STINGERE");
    private static readonly BudgetLine ExternalInvestment1999 = new("external_investment_subsidies_1999", BudgetGroup.Revenue, "Subsidies for investments from external sources (1999)", "Subvenții pentru investiții din surse externe", null, "SURSE EXTERNE");
    private static readonly BudgetLine SpecialPurpose = new("special_purpose_revenue_2000_2003", BudgetGroup.Revenue, "Special-purpose revenue (2000–2003)", "Venituri cu destinație specială (din venituri proprii)", "31.02", "DESTINATIE SPECIALA", Within: true);
    private static readonly BudgetLine VatLocal2001 = new("vat_local_budgets_2001_2002", BudgetGroup.Revenue, "VAT amounts for local budgets (2001–2002)", "Sume defalcate din TVA pentru bugetele locale", "33.02", "TVA PENTRU BUGETE");
    private static readonly BudgetLine VatEducation2003 = new("vat_education_2003", BudgetGroup.Revenue, "VAT amounts for education, nurseries and agricultural advice centres (2003)", "Sume defalcate din TVA pentru învățământ, creșe, centre județene și locale de consultanță agricolă", "33.02.01", "CONSULTANTA AGRICOLA");
    private static readonly BudgetLine VatHeatingOld = new("vat_heating_subsidy_2003_2005", BudgetGroup.Revenue, "VAT amounts for subsidising heat supplied to households (2003–2005)", "Sume defalcate din TVA pentru subvenționarea energiei termice livrate populației", "33.02.02", "ENERGIEI TERMICE LIVRATE POPULATIEI");
    private static readonly BudgetLine IncomeTaxSharesOld = new("income_tax_shares_2000_2003", BudgetGroup.Revenue, "Shares of income tax (2000–2003)", "Cote defalcate din impozitul pe venit", "34.02.01", "DEFALCATE DIN IMPOZITUL PE VENIT;34 02 01");
    private static readonly BudgetLine IncomeTaxEqualisationOld = new("income_tax_equalisation_2000_2003", BudgetGroup.Revenue, "Income-tax amounts for equalisation (2000–2003)", "Sume defalcate din impozitul pe venit pentru echilibrare", "34.02.02", "PENTRU ECHILIBRARE;34 02 02");
    private static readonly BudgetLine IncomeTaxHeating = new("income_tax_heating_2000_2002", BudgetGroup.Revenue, "Income-tax amounts for heat supplied to households (2000–2002)", "Sume defalcate din impozitul pe venit pentru energia termică livrată populației", "34.02.03", "TERMICA;34 02 03");
    private static readonly BudgetLine CountyEqualisationOld = new("county_equalisation_2000_2003", BudgetGroup.Revenue, "Amounts allocated by the county council for equalisation (2000–2003)", "Sume alocate de consiliul județean pentru echilibrare", "34.02.04", "ALOCATE;34 02 04");
    private static readonly BudgetLine ExternalLoans = new("external_loan_subsidies_2000_2003", BudgetGroup.Revenue, "Subsidies for investments partly financed from external loans (2000–2003)", "Subvenții pentru investiții finanțate parțial din împrumuturi externe", "37.02.03", "IMPRUMU;EXTERNE");
    private static readonly BudgetLine CurrentRevenue2004 = new("current_revenue_2004", BudgetGroup.Revenue, "Current revenue, within own revenue (2004)", "Venituri curente (din venituri proprii)", "00.02", "VENITURI CURENTE", Within: true);
    private static readonly BudgetLine CapitalRevenue2004 = new("capital_revenue_2004", BudgetGroup.Revenue, "Capital revenue, within own revenue (2004)", "Venituri din capital (din venituri proprii)", "30.00", "VENITURI DIN CAPITAL", Within: true);
    private static readonly BudgetLine WageTaxShares = new("wage_tax_shares_2004_2005", BudgetGroup.Revenue, "Shares of wage tax (2004–2005)", "Cote defalcate din impozitul pe salarii", "32.02", "IMPOZITUL PE SALARII", Within: true);
    private static readonly BudgetLine IncomeTaxShares2004 = new("income_tax_shares_2004_2005", BudgetGroup.Revenue, "Shares of income tax (2004–2005)", "Cote defalcate din impozitul pe venit", "31.02.01", "COTE DEFALCATE DIN IMPOZITUL PE VENIT", Within: true);
    private static readonly BudgetLine CountyEqualisation2004 = new("county_equalisation_2004_2005", BudgetGroup.Revenue, "Amounts allocated by the county council for equalising local budgets (2004–2005)", "Sume alocate de consiliul județean pentru echilibrarea bugetelor locale", "31.02.03", "ECHILIBRAREA BUGETELOR LOCALE", Within: true);
    private static readonly BudgetLine VatEducation2004 = new("vat_education_child_protection_2004_2005", BudgetGroup.Revenue, "VAT amounts for state pre-university education, nurseries, agricultural advice centres and child protection (2004–2005)", "Sume defalcate din TVA pentru învățământul preuniversitar de stat, creșe, centre județene și locale de consultanță agricolă, precum și pentru susținerea sistemului de protecție a copilului", "33.02.01", "PROTECTIE A COPILULUI");
    private static readonly BudgetLine IncomeTaxLocal2004 = new("income_tax_local_budgets_2004", BudgetGroup.Revenue, "Income-tax amounts for local budgets (2004)", "Sume defalcate din impozitul pe venit pentru bugetele locale", "31.02.02", "BUGETELE LOCALE;31 02 02");
    private static readonly BudgetLine VatHeatingSystems2005 = new("vat_heating_systems_2005", BudgetGroup.Revenue, "VAT amounts for modernising district heating systems (2005)", "Sume defalcate din TVA pentru retehnologizarea, modernizarea și dezvoltarea sistemelor centralizate de producere și distribuție a energiei termice", "33.02.03", "SISTEMELOR CENTRALIZATE");
    private static readonly BudgetLine VatRoads2005 = new("vat_roads_2005", BudgetGroup.Revenue, "VAT amounts for county and commune roads (2005)", "Sume defalcate din TVA pentru drumurile județene și comunale", "33.02.04", "DRUMURILE");
    private static readonly BudgetLine VatDisability2005 = new("vat_disability_culture_equalisation_2005", BudgetGroup.Revenue, "VAT amounts for disability protection, culture and religion, and equalisation (2005)", "Sume defalcate din TVA pentru susținerea sistemului de protecție a persoanelor cu handicap, cultură și culte și echilibrarea bugetelor locale", "33.02.05", "HANDICAP");
    private static readonly BudgetLine VatSocialAid2005 = new("vat_social_aid_heating_2005", BudgetGroup.Revenue, "VAT amounts for social aid and home-heating aid (2005)", "Sume defalcate din TVA pentru ajutor social și ajutor pentru încălzirea locuinței cu lemne, cărbuni și combustibili petrolieri", "33.02.06", "AJUTOR SOCIAL");
    private static readonly BudgetLine VatRecords2005 = new("vat_population_records_2005", BudgetGroup.Revenue, "VAT amounts for community population-records services (2005)", "Sume defalcate din TVA pentru finanțarea serviciilor comunitare de evidență a persoanelor", "33.02.07", "EVIDENTA A PERSOANELOR");
    private static readonly BudgetLine OtherRevenue1999 = Other("other_revenue_1999", BudgetGroup.Revenue, "1999");
    private static readonly BudgetLine OtherRevenue2000 = Other("other_revenue_2000", BudgetGroup.Revenue, "2000");
    private static readonly BudgetLine OtherRevenue2001 = Other("other_revenue_2001_2002", BudgetGroup.Revenue, "2001–2002");
    private static readonly BudgetLine OtherRevenue2003 = Other("other_revenue_2003", BudgetGroup.Revenue, "2003");
    private static readonly BudgetLine OtherRevenue2004 = Other("other_revenue_2004", BudgetGroup.Revenue, "2004");
    private static readonly BudgetLine OtherRevenue2005 = Other("other_revenue_2005", BudgetGroup.Revenue, "2005");
    private static readonly BudgetLine MaterialsServices = new("materials_services_1999_2005", BudgetGroup.Title, "Materials and services (1999–2005)", "Cheltuieli materiale și servicii", null, "MAT;SERVICII");
    private static readonly BudgetLine Subsidies1999 = new("subsidies_1999", BudgetGroup.Title, "Subsidies (1999)", "Subvenții", null, "SUBVENTII");
    private static readonly BudgetLine SubsidiesTransfers = new("subsidies_transfers_2000_2005", BudgetGroup.Title, "Subsidies and transfers (2000–2005)", "Subvenții și transferuri", "34+38", "SUBVENTII SI TRANSFERURI");
    private static readonly BudgetLine OtherExpenditure1999 = new("other_expenditure_1999", BudgetGroup.Title, "Other expenditure (1999 table)", "Alte cheltuieli", null, "ALTE CHELT");
    private static readonly BudgetLine OtherExpenditureOld = new("other_expenditure_2000_2005", BudgetGroup.Title, "Other expenditure (2000–2005 table)", "Alte cheltuieli", null, "ALTE CHELTUIELI");
    private static readonly BudgetLine PublicAuthorities = new("public_authorities_2000_2005", BudgetGroup.Chapter, "Public authorities (2000–2005)", "Autorități publice", "51.02", "AUTORITATI PUBLICE");
    private static readonly BudgetLine EducationOld = new("education_2000_2005", BudgetGroup.Chapter, "Education (2000–2005)", "Învățământ", "57.02", "INVATAMINT|INVATAMANT");
    private static readonly BudgetLine CultureOld = new("culture_2000_2005", BudgetGroup.Chapter, "Culture (2000–2005)", "Cultură", "59.02", "CULTURA");
    private static readonly BudgetLine SocialAssistanceOld = new("social_assistance_2000_2005", BudgetGroup.Chapter, "Social assistance (2000–2005)", "Asistență socială", "60.02", "ASISTENTA SOCIALA");
    private static readonly BudgetLine PublicServicesOld = new("public_services_housing_2000_2005", BudgetGroup.Chapter, "Public services and development, housing (2000–2005)", "Servicii și dezvoltare publică și locuințe", "63.02", "SERVICII SI DEZVOLTARE PUBLICA");
    private static readonly BudgetLine EnvironmentWater2005 = new("environment_water_2005", BudgetGroup.Chapter, "Environment and water (2005)", "Mediu și ape", "64.02", "MEDIU SI APE");
    private static readonly BudgetLine TransportOld = new("transport_communications_2000_2005", BudgetGroup.Chapter, "Transport and communications (2000–2005)", "Transporturi și comunicații", "68.02", "TRANSPORTURI");
    private static readonly BudgetLine OtherChapters2000 = Other("other_chapters_2000_2004", BudgetGroup.Chapter, "2000–2004");
    private static readonly BudgetLine OtherChapters2005 = Other("other_chapters_2005", BudgetGroup.Chapter, "2005");
    private static readonly BudgetLine Population1999 = new("population_1999", BudgetGroup.NotBudget, "Population (1999 table)", "Număr populație", null, "POPULATIE");

    private static readonly BudgetLine[] TitlesOld = [Expenditure, Personnel, MaterialsServices, SubsidiesTransfers, Capital, OtherExpenditureOld];
    private static readonly BudgetLine[] ChaptersOld = [PublicAuthorities, EducationOld, CultureOld, SocialAssistanceOld, PublicServicesOld, TransportOld, OtherChapters2000];
    private static readonly BudgetLine[] Titles2009 = [Expenditure, Personnel, GoodsServices, Interest, Subsidies, TransfersPublic, OtherTransfers, EuProjects, SocialAssistance, OtherExpenditure, Capital, FinancialOperations, Recovered];
    private static readonly BudgetLine[] Titles2016 = [Expenditure, Personnel, GoodsServices, Interest, Subsidies, TransfersPublic, OtherTransfers, EuProjects, SocialAssistance, EuProjects20142020, OtherExpenditure, Capital, FinancialOperations, Recovered];
    private static readonly BudgetLine[] Titles2022 = [Expenditure, Personnel, GoodsServices, Interest, Subsidies, TransfersPublic, OtherTransfers, EuProjects, SocialAssistance, EuProjects20142020, OtherExpenditure, PnrrGrant, PnrrLoan, Capital, FinancialOperations, Recovered];
    private static readonly BudgetLine[] Chapters2011 = [GeneralServices, Defence, Education, Health, Culture, SocialInsurance, Housing, Environment, Fuel, Transport];
    private static readonly BudgetLine[] Chapters2023 = [GeneralServices, Defence, Education, Health, Culture, SocialInsurance, Housing, Environment, GeneralEconomic, Fuel, Agriculture, Transport, OtherEconomic];
    private static readonly BudgetLine[] Vat2016 = [VatCounty, VatLocal, VatRoads, VatEqualisation, VatRural, VatPrivateEducation];

    private static readonly BudgetLine[] Columns2024 =
    [
        Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, CountyFund, PerformingArts, IlfovAmounts,
        .. Vat2016, VoluntaryTransfers, AssetSales,
        StateSubsidies, OtherAdminSubsidies, EuPayments, EuOther, Eu20142020, OtherRevenue2024,
        .. Titles2022,
        .. Chapters2023,
    ];

    public static IReadOnlyList<BudgetLayout> All { get; } =
    [
        new("1999", ["1999"],
        [
            Revenue, OwnRevenueOld, WageTaxShares1999, WageTaxAmounts1999, Heating1999, Arrears1999, ExternalInvestment1999, OtherRevenue1999,
            Expenditure, Personnel, MaterialsServices, Subsidies1999, Capital, OtherExpenditure1999, Population1999,
        ]),
        new("2000", ["2000"],
        [
            Revenue, OwnRevenueOld, SpecialPurpose, IncomeTaxSharesOld, IncomeTaxEqualisationOld, IncomeTaxHeating, CountyEqualisationOld, ExternalLoans, OtherRevenue2000,
            .. TitlesOld, .. ChaptersOld,
        ]),
        new("2001–2002", ["2001", "2002"],
        [
            Revenue, OwnRevenueOld, SpecialPurpose, VatLocal2001, IncomeTaxSharesOld, IncomeTaxEqualisationOld, IncomeTaxHeating, CountyEqualisationOld, ExternalLoans, OtherRevenue2001,
            .. TitlesOld, .. ChaptersOld,
        ]),
        new("2003", ["2003"],
        [
            Revenue, OwnRevenueOld, SpecialPurpose, VatEducation2003, VatHeatingOld, IncomeTaxSharesOld, IncomeTaxEqualisationOld, CountyEqualisationOld, ExternalLoans, OtherRevenue2003,
            .. TitlesOld, .. ChaptersOld,
        ]),
        new("2004", ["2004"],
        [
            Revenue, OwnRevenue, CurrentRevenue2004, CapitalRevenue2004, WageTaxShares, IncomeTaxShares2004, CountyEqualisation2004, VatEducation2004, VatHeatingOld, IncomeTaxLocal2004, OtherRevenue2004,
            .. TitlesOld, .. ChaptersOld,
        ]),
        new("2005", ["2005"],
        [
            Revenue, OwnRevenue, WageTaxShares, IncomeTaxShares2004, CountyEqualisation2004, VatEducation2004, VatHeatingOld, VatHeatingSystems2005, VatRoads2005, VatDisability2005, VatSocialAid2005, VatRecords2005, OtherRevenue2005,
            .. TitlesOld,
            PublicAuthorities, EducationOld, CultureOld, SocialAssistanceOld, PublicServicesOld, EnvironmentWater2005, TransportOld, OtherChapters2005,
        ]),
        new("2006", ["2006"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, VatCounty, VatLocal, VatHeatingSubsidy2006, VatHeatingSystems, VatRoads, VatEqualisation, VatRural, OtherRevenue2006,
            Expenditure, Personnel, GoodsServices, Subsidies, OtherTransfers, SocialAssistance, Capital, OtherExpenditure2006,
            GeneralServices, Defence, Education, Health, Culture, SocialInsurance, HousingEnvironment, EconomicActions2006, OtherChapters2006,
        ]),
        new("2007–2008", ["2007", "2008"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, VatCounty, VatLocal, VatHeatingSystems, VatRoads, VatEqualisation, VatRural, StateSubsidies, OtherRevenue2007,
            Expenditure, Personnel, GoodsServices, Interest, Subsidies, TransfersPublic, OtherTransfers, SocialAssistance, Capital, OtherExpenditure2006,
            GeneralServices, Defence, Education, Health, Culture, SocialInsurance, HousingEnvironment, Fuel, Transport, OtherChapters2007,
        ]),
        new("2009–2010", ["2009", "2010"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, VatCounty, VatLocal, VatRoads, VatEqualisation, VatRural, StateSubsidies, OtherRevenue2009,
            .. Titles2009,
            GeneralServices, Defence, Education, Health, Culture, SocialInsurance, HousingEnvironment, Fuel, Transport, OtherChapters2007,
        ]),
        new("2011–2014", ["2011", "2012", "2013", "2014"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, VatCounty, VatLocal, VatRoads, VatEqualisation, VatRural, StateSubsidies, EuPayments, OtherRevenue2011,
            .. Titles2009,
            GeneralServices, Defence, Education, Health, Culture, SocialInsurance, Housing, Environment, Fuel, Transport, OtherChapters2011,
        ]),
        new("2015", ["2015"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, VatCounty, VatLocal, VatRoads, VatEqualisation, VatRural, StateSubsidies, Eu2015, OtherRevenue2015,
            .. Titles2009,
            .. Chapters2011, OtherChapters2015,
        ]),
        new("2016–2018", ["2016", "2017", "2018"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, .. Vat2016, StateSubsidies, EuPayments, Eu20142020, OtherRevenue2016,
            .. Titles2016,
            .. Chapters2011, OtherChapters2015,
        ]),
        new("2019–2021", ["2019", "2020", "2021"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, CountyFund, .. Vat2016, StateSubsidies, EuPayments, Eu20142020, OtherRevenue2016,
            .. Titles2016,
            .. Chapters2011, OtherChapters2015,
        ]),
        new("2022", ["2022"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, CountyFund, .. Vat2016, StateSubsidies, EuPayments, Eu20142020, OtherRevenue2016,
            .. Titles2022,
            .. Chapters2011, OtherChapters2015,
        ]),
        new("2023", ["2023"],
        [
            Revenue, OwnRevenue, IncomeTaxShares, IncomeTaxEqualisation, CountyFund, PerformingArts,
            .. Vat2016, VoluntaryTransfers, AssetSales,
            StateSubsidies, OtherAdminSubsidies, EuPayments, EuOther, Eu20142020, OtherRevenue2024,
            .. Titles2022,
            .. Chapters2023,
        ]),
        new("2024", ["2024"], Columns2024),

        // 2025 ("Anexa24_2025.xlsx", six stacked sheets, LocalBudgetStacked): the 2024 table's 50 columns, numbered 1–50 with
        // the same budget codes and headings worded nearly alike (cited in the module README). Two headings are misspelt
        // ("Asistenta sociale", "Cultua, recreere si religie") and are read by their codes, which is reported.
        new("2025", ["2025"], Columns2024),
    ];

    /// <summary>
    /// The shares and amounts of tax on personal income that the tables list within own revenue, subtracted from it for
    /// "own revenue without the income-tax shares": since 2006 every line of chapter 04.02, "Cote și sume defalcate din
    /// impozitul pe venit"; in 2004–2005 the lines 31.02.01 (cote defalcate din impozitul pe venit), 31.02.03 (sume alocate
    /// de consiliul județean pentru echilibrarea bugetelor locale, worded as 04.02.04 is in 2006) and 32.02 (cote defalcate
    /// din impozitul pe salarii, shares of the tax on wages). 31.02.02 (2004) is outside own
    /// revenue and so not subtracted. The 1999–2003 tables count own revenue without the shares (no line to subtract).
    /// </summary>
    public static IReadOnlyList<string> IncomeTaxLineIds { get; } =
        [IncomeTaxShares.Id, IncomeTaxEqualisation.Id, CountyFund.Id, PerformingArts.Id, IlfovAmounts.Id, IncomeTaxShares2004.Id, CountyEqualisation2004.Id, WageTaxShares.Id];

    public static BudgetLayout ForYear(string year) =>
        All.FirstOrDefault(l => l.Years.Contains(year))
        ?? throw new InvalidDataException($"Local budgets: no known table layout for {year}.");

    /// <summary>Every line in first-appearance order, each once.</summary>
    public static IReadOnlyList<BudgetLine> Lines { get; } = All.SelectMany(l => l.Columns).DistinctBy(l => l.Id).ToList();

    /// <summary>The years whose table has a line, e.g. "2006, 2024" or "2011–2014, 2024".</summary>
    public static string YearsOf(string lineId)
    {
        var years = All.Where(l => l.Has(lineId)).SelectMany(l => l.Years).Select(y => int.Parse(y, CultureInfo.InvariantCulture)).Order().ToList();
        var ranges = new List<string>();
        for (var i = 0; i < years.Count;)
        {
            var j = i;
            while (j + 1 < years.Count && years[j + 1] == years[j] + 1)
            {
                j++;
            }

            ranges.Add(i == j ? years[i].ToString(CultureInfo.InvariantCulture) : $"{years[i]}–{years[j]}");
            i = j + 1;
        }

        return string.Join(", ", ranges);
    }

    private static BudgetLine Other(string id, BudgetGroup group, string years) => group == BudgetGroup.Revenue
        ? new(id, group, $"Other revenue ({years} table)", "Alte venituri", null, "ALTE;VENITURI")
        : new(id, group, $"Other chapters ({years} table)", "Alte cheltuieli", null, "ALTE CHELTUIELI");
}
