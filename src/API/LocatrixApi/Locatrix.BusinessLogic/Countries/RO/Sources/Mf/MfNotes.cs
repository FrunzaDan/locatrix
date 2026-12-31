namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>The published notes of the MF datasets (Romanian in Core/Localisation/ro/mf-firms.json).</summary>
public static class MfNotes
{
    private const string Seat = "The seat does not show where a firm works: a firm counts where ANAF lists its seat today, so Bucharest, Ilfov and county seats include firms that work across the country (their turnover and employees too).";

    private const string Today = "Today's seat for every year: ANAF's identification file of June 2026 (updated July) places firms of every year; a firm that moved counts at its last seat, and a firm ANAF's file no longer lists counts in the national value only (the update report gives their number and turnover per year).";

    private const string Survivors = "Older years by place count mostly the firms that still exist. A firm struck off before June 2021, the oldest ANAF file read here, has no known seat: it counts in the national value and in no municipality or county. That is 46 % of the firms that filed for 2008, 13 % for 2020 and 1 % for 2025. So a place's growth before 2021 partly comes from this; compare places within one year instead.";

    private const string Types = "Filers: economic operators filing abbreviated, full (long and short balance sheets, annual reports) or IFRS statements, one per tax code. Left out: NGOs, banks, credit cooperatives, insurers and insurance brokers, private pension funds, investment and financial-instrument firms, non-bank financial and payment institutions and the bank-loan guarantee fund (other statement layouts).";

    private const string Files = "Per year and filer type the file MF published last is read: MF republished the 2011–2020 files with late filers in 2021 and 2022, the 2023 files in 2025 and the 2024 files in 2026 (situatii_financiare_2024_actualizat); a firm in two files of a year counts once.";

    private const string Money = "Lei at current prices (nominal), as filed; negative values are kept where the statements have them (equity, cash and a few others).";

    private const string Private = "Counts and sums per place only: no firm's name, tax code or statement is published.";

    private const string NoDirection = "No direction: more firms, turnover or profit is neither better nor worse here.";

    private const string Directions = "Lower is better for debts, losses and firms reporting a loss; more firms, turnover or profit is neither better nor worse here.";

    public static readonly IReadOnlyList<string> Statements =
    [
        Seat, Today, Survivors, Types, Files, Money,
        "Each year has the lines of that year's statement layouts: the patrimony of autonomous state companies and the public patrimony are not in every year's files.",
        Private, Directions,
    ];

    public static readonly IReadOnlyList<string> Sections =
    [
        "The section is that of the main activity (CAEN Rev.2 class) a firm wrote in its statement; codes whose division is in no CAEN Rev.2 section count in no section (the update report gives their number). The 2025 statements mix CAEN Rev.2 and Rev.3 codes, and a code alone does not say its revision: each is read both ways, the CAEN Rev.3 reading through INS's correspondence table CAEN Rev.2 - CAEN Rev.3 (September 2026), and counts in a section only when both readings name the same CAEN Rev.2 section. Firms whose code could mean two sections (online and intermediated trade, agents, couriers, among others) count in none, so 2025 is a break in series: its sections hold fewer firms than the year's total, and most firms left out have a code that could mean trade (G) or support services (N) (the update report lists every code left out with its firms, employees and turnover).",
        "A municipality without a filing firm of a section has no value for it; counties and the country have every section.",
        Seat, Today, Survivors, Types, Files, Money, Private, NoDirection,
    ];
}
