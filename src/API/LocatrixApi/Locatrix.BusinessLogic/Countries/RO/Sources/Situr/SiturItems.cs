using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Situr;

/// <summary>
/// The records behind SITUR's counts (ADR-0083): one per listed unit, built from a row of its list. Names follow the
/// owner's rule (2026-12-11): legal entities only. A unit's name and operator are published only when the operator's
/// own name carries a company legal form (SRL, SA, SNC, SCS, SCA) or names a public body, an association or a place of
/// worship, and is not a sole trader (PFA, II, IF); the name is also left out when it is only a given name
/// ("Casa Maria"). Anything in doubt has no name: the record shows its type and address.
/// </summary>
public static partial class SiturItems
{
    private static readonly HashSet<string> GenericWords = new(StringComparer.Ordinal)
    {
        "VILA", "VILE", "CASA", "CASUTA", "CABANA", "PENSIUNEA", "PENSIUNE", "HOTEL", "MOTEL", "HOSTEL", "CAMERE", "CAMERA", "APARTAMENT",
        "APARTAMENTE", "DE", "LA", "LUI", "SI", "AGENTIA", "AGENTIE", "TRAVEL", "TOUR", "TURISM", "PARTIA", "BUNGALOW", "BUNGALOURI", "STUDIO",
    };

    /// <summary>Common Romanian given names (name keys), so a name that is only one ("Casa Maria") is taken for a person's.</summary>
    private static readonly HashSet<string> GivenNames = new(StringComparer.Ordinal)
    {
        "ADA", "ADELA", "ADRIAN", "ADRIANA", "ALEXANDRA", "ALEXANDRU", "ALINA", "ANA", "ANCA", "ANDA", "ANDREEA", "ANDREI", "ANGELA", "ANISOARA",
        "ANTON", "ANTONIA", "ARIANA", "AURA", "AURELIA", "AURELIAN", "BIANCA", "BOGDAN", "BRANDUSA", "CAMELIA", "CAMIL", "CAMILA", "CARMEN",
        "CATALIN", "CATALINA", "CATINCA", "CLAUDIA", "CLAUDIU", "CORINA", "CORNEL", "CORNELIA", "COSMIN", "COSTEL", "CRISTI", "CRISTIAN",
        "CRISTINA", "DAN", "DANA", "DANIEL", "DANIELA", "DARIA", "DARIUS", "DAVID", "DELIA", "DENISA", "DIANA", "DOINA", "DORIN", "DORINA",
        "DUMITRU", "ELENA", "ELISA", "EMA", "EMANUEL", "EMIL", "EMILIA", "EUGEN", "EUGENIA", "EVA", "FLORIN", "FLORINA", "GABI", "GABRIEL",
        "GABRIELA", "GEORGE", "GEORGIANA", "GHEORGHE", "GIGI", "GINA", "HORIA", "HORATIU", "IOAN", "IOANA", "IONELA", "IONUT", "IRINA", "IULIA",
        "IULIAN", "IULIANA", "IVAN", "LARA", "LAURA", "LAURENTIU", "LAVINIA", "LIA", "LIDIA", "LILIANA", "LIVIU", "LORENA", "LUCIA", "LUCIAN",
        "LUIZA", "LUMINITA", "MADALINA", "MAGDA", "MARA", "MARCEL", "MARCU", "MARIA", "MARIAN", "MARIANA", "MARINA", "MARIUS", "MARTA",
        "MARTIN", "MAYA", "MAIA", "MIHAELA", "MIHAI", "MIRCEA", "MIRELA", "MONICA", "NADIA", "NATALIA", "NICOLAE", "NICOLETA", "NICU", "NINA",
        "NOEMI", "OANA", "OCTAVIAN", "OLGA", "OLIVIA", "PAUL", "PAULA", "PETRU", "RADU", "RALUCA", "RAZVAN", "REBECA", "RODICA", "ROXANA",
        "RUXANDRA", "SANDA", "SANDRA", "SARA", "SILVIA", "SIMONA", "SOFIA", "SORIN", "SORINA", "STEFAN", "STEFANIA", "TEODOR", "TEODORA",
        "TIBERIU", "TUDOR", "VALENTIN", "VALERIA", "VALERIU", "VASILE", "VERONICA", "VICTOR", "VICTORIA", "VIOLETA", "VLAD", "ZENO",
        "ADI", "ADINA", "ALBERT", "ALEX", "ALEXIA", "ALIN", "AMALIA", "AMELIA", "ANASTASIA", "ANDRA", "ANDRADA", "ANETA", "ANITA", "ANNA",
        "ANTONIO", "ARTUR", "BEATRICE", "CEZAR", "CIPRIAN", "CLARA", "COSTIN", "CRISTIANA", "DAMIAN", "DENIS", "DIA", "DINA", "DOMNICA",
        "DORU", "ELIS", "ELIZA", "EMANUELA", "ERIKA", "ESTERA", "FLAVIA", "FLAVIU", "GEORGIA", "GRETA", "HANNA", "ILEANA", "INGRID",
        "ISABELA", "IZABELA", "JANA", "JULIA", "KARINA", "LEONARD", "LEONTINA", "LIVIA", "LUCA", "MARGARETA", "MARIOARA", "MATEI",
        "MELANIA", "MIA", "MICHAELA", "MIHNEA", "NICOLA", "NORA", "OVIDIU", "PATRICIA", "PAULINA", "RAMONA", "REMUS", "RITA", "ROBERT",
        "ROMEO", "ROZALIA", "SABINA", "SAMUEL", "SEBASTIAN", "SERGIU", "SILVIU", "SONIA", "STELA", "STELIAN", "SUZANA", "TAMARA", "TATIANA",
        "TEO", "TINA", "VALI", "VERA", "VIORICA", "VIORELA", "ZOE",
    };

    /// <summary>The cell as the source writes it, or null when it is blank or "-".</summary>
    public static string? Clean(string? cell) => string.IsNullOrWhiteSpace(cell) || cell.Trim() == "-" ? null : cell.Trim();

    /// <summary>True when the operator's own name shows it is a legal entity and not a sole trader or a person.</summary>
    public static bool IsLegalEntity(string? operatorName)
    {
        if (Clean(operatorName) is not { } text)
        {
            return false;
        }

        var key = NameNormalizer.Key(text);
        return !SoleTraderRegex().IsMatch(key) && (CompanyRegex().IsMatch(key) || InstitutionRegex().IsMatch(key));
    }

    /// <summary>True when the name is only a given name, or given names with generic words ("Casa Maria", "Vila Lara &amp; Maya").</summary>
    public static bool IsPersonLike(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var tokens = NameNormalizer.Key(name).Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(t => !GenericWords.Contains(t)).ToList();
        return tokens.Count > 0 && tokens.All(t => GivenNames.Contains(t));
    }

    /// <summary>The name to publish: the unit's, only when its operator is a legal entity and the name is not a person's; else null.</summary>
    public static string? PublishedName(string? name, string? operatorName) =>
        Clean(name) is { } text && IsLegalEntity(operatorName) && !IsPersonLike(text) ? text : null;

    /// <summary>A classified accommodation unit (a list of classified, struck-off or withdrawn units), with its spaces and bed places as weights left to the measure.</summary>
    public static CountedItem Accommodation(SiturRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        var op = row["Operator Economic"];
        var fields = Fields(
            (ItemFields.Kind, row["Tip unitate"]),
            (ItemFields.Category, row["Tip categorie"].Length > 0 ? row["Tip categorie"] : row["Categorie"]),
            (ItemFields.Address, row["Alte detalii adresă"]),
            (ItemFields.Locality, SubLocality(row["Localitate"])),
            (ItemFields.Operator, IsLegalEntity(op) ? op : null),
            (ItemFields.Capacity, Capacity(row["Număr locuri"], row["Număr spații"])),
            (ItemFields.Status, row["Motivație"]));
        return new CountedItem(PublishedName(row["Nume unitate"], op), fields, Ref: Clean(row["Număr autorizație"]));
    }

    /// <summary>A travel agency of a list of licensed, struck-off or withdrawn agencies.</summary>
    public static CountedItem Agency(SiturRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        var op = row["Operator economic"];
        var fields = Fields(
            (ItemFields.Kind, row["Tip agenție"]),
            (ItemFields.Address, First(row, "Adresă", "Detalii adresă")),
            (ItemFields.Locality, row["Localitate"]),
            (ItemFields.Operator, IsLegalEntity(op) ? op : null),
            (ItemFields.Status, row["Motivație"]));
        return new CountedItem(PublishedName(row["Denumirea agenției"], op), fields, Ref: Clean(First(row, "Număr LICENȚĂ", "Nr. LICENȚĂ")));
    }

    /// <summary>A food service unit of a list of struck-off or withdrawn certificates.</summary>
    public static CountedItem FoodUnit(SiturRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        var op = row["Operator Economic"];
        var fields = Fields(
            (ItemFields.Kind, row["Tip structură"]),
            (ItemFields.Category, row["Categoria"]),
            (ItemFields.Address, row["Detalii adresă"]),
            (ItemFields.Locality, First(row, "Localitate", "Localitate/Sector")),
            (ItemFields.Operator, IsLegalEntity(op) ? op : null),
            (ItemFields.Capacity, row["Nr. locuri"]),
            (ItemFields.Status, row["Motivație"]));
        return new CountedItem(PublishedName(row["Denumirea unității"], op), fields, Ref: Clean(First(row, "Număr certificat", "Nr. certificat")));
    }

    /// <summary>
    /// An accredited tourist information centre: the centre is a public or association establishment, so its name is published
    /// (the register's own text); its administrator only when that is a legal entity. Phone, e-mail and web address are never read.
    /// </summary>
    public static CountedItem Centre(SiturRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        var op = row["Administrator centru"];
        var fields = Fields(
            (ItemFields.Address, row["Adresă"]),
            (ItemFields.Operator, IsLegalEntity(op) ? op : null));
        return new CountedItem(Clean(row["Denumire centru"]), fields, Ref: Clean(row["Certificat de acreditare/reacreditare nr."]));
    }

    /// <summary>An approved ski slope: its difficulty, place, length in metres and administrator when that is a legal entity.</summary>
    public static CountedItem Slope(SiturRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        var op = row["Administrator"];
        var length = Clean(row["Lungime (metri)"]);
        var fields = Fields(
            (ItemFields.Kind, row["Grad de dificultate"]),
            (ItemFields.Address, row["Amplasare"]),
            (ItemFields.Operator, IsLegalEntity(op) ? op : null),
            (ItemFields.Length, length is null ? null : $"{length} m"));
        return new CountedItem(PublishedName(row["Denumire pârtie schi"], op), fields, Ref: Clean(row["Nr. certificat"]));
    }

    /// <summary>A certified tourist resort: its name (a place's, not a person's) and whether it is of national or local interest.</summary>
    public static CountedItem Resort(SiturRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        return new CountedItem(Clean(row["Denumire"]), Fields((ItemFields.Kind, row["Tip"])));
    }

    private static string? First(SiturRow row, params string[] columns) => columns.Select(c => Clean(row[c])).FirstOrDefault(v => v is not null);

    /// <summary>The locality cell only when it names a village or locality after the municipality ("Com. Bran, Sat Şimon"), so the list does not repeat the place it is under.</summary>
    private static string? SubLocality(string locality) => Clean(locality) is { } text && text.Contains(',', StringComparison.Ordinal) ? text : null;

    private static string? Capacity(string places, string spaces)
    {
        var parts = new List<string>();
        if (Clean(places) is { } p)
        {
            parts.Add($"{p} locuri");
        }

        if (Clean(spaces) is { } s)
        {
            parts.Add($"{s} spații");
        }

        return parts.Count > 0 ? string.Join(", ", parts) : null;
    }

    private static Dictionary<string, string>? Fields(params (string Id, string? Value)[] values)
    {
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (id, value) in values)
        {
            if (Clean(value) is { } text)
            {
                fields[id] = text;
            }
        }

        return fields.Count > 0 ? fields : null;
    }

    // Keys come from NameNormalizer.Key: upper case, no diacritics, punctuation as spaces ("S.R.L." → "S R L", "P.F.A." → "P F A").
    [GeneratedRegex(@"\b(SRL|S R L|SRLD|S R L D|SA|S A|SNC|S N C|SCS|S C S|SCA|S C A|SC|S C)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex CompanyRegex();

    [GeneratedRegex(@"^(PRIMARIA|CONSILIUL|COMUNA|ORASUL|MUNICIPIUL|UNIVERSITATEA|ASOCIATIA|FUNDATIA|PAROHIA|MANASTIREA|EPISCOPIA|ARHIEPISCOPIA|REGIA|COMPANIA|SOCIETATEA|COOPERATIVA|INSTITUTUL|CLUBUL|SCOALA|LICEUL|COLEGIUL|DIRECTIA|SPITALUL|CENTRUL)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex InstitutionRegex();

    [GeneratedRegex(@"\b(PFA|P F A|II|I I|IF|I F|IIF|I I F|INTREPRINDERE|PERSOANA FIZICA|FAMILIALA|FAMILIAL|AUTORIZATA)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex SoleTraderRegex();
}
