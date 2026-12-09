namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>The published notes of the MF datasets (Romanian in Core/Localisation/ro/mf-firms.json).</summary>
public static class MfNotes
{
    private const string Seat = "Seat is not place of activity: a firm counts where ANAF lists its seat today, so Bucharest, Ilfov and county seats carry firms that work across the country (their turnover and employees too).";

    private const string Today = "Today's seat for every year: ANAF's identification file of June 2026 (updated July) places firms of every year; a firm that moved counts at its last seat, and a firm ANAF's file no longer lists counts in the national value only (the build report gives their number and turnover per year).";

    private const string Types = "Filers: economic operators filing abbreviated, full (long and short balance sheets, annual reports) or IFRS statements, one per tax code. Left out: NGOs, banks, credit cooperatives, insurers and insurance brokers, private pension funds, investment and financial-instrument firms, non-bank financial and payment institutions and the bank-loan guarantee fund (other statement layouts).";

    private const string Files = "Per year and filer type the file MF published last is read: MF republished the 2011–2020 files with late filers in 2021 and 2022, the 2023 files in 2025 and the 2024 files in 2026 (situatii_financiare_2024_actualizat); a firm in two files of a year counts once.";

    private const string Money = "Lei at current prices (nominal), as filed; negative values are kept where the statements have them (equity, cash and a few others).";

    private const string Private = "Counts and sums per place only: no firm's name, tax code or statement is published (Research 13).";

    private const string NoDirection = "No direction: more firms, turnover or profit is neither better nor worse here.";

    public static readonly IReadOnlyList<string> Statements =
    [
        Seat, Today, Types, Files, Money,
        "Each year has the lines of that year's statement layouts: the patrimony of autonomous state companies and the public patrimony are not in every year's files.",
        Private, NoDirection,
    ];

    public static readonly IReadOnlyList<string> Sections =
    [
        "The section is that of the main activity (CAEN Rev.2 class) a firm wrote in its statement; codes whose division is in no CAEN Rev.2 section count in no section (the build report gives their number). 2025 is not included: its statements mix CAEN Rev.2 and Rev.3 codes.",
        "A municipality without a filing firm of a section has no value for it; counties and the country have every section.",
        Seat, Today, Types, Files, Money, Private, NoDirection,
    ];
}
