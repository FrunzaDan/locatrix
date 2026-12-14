using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;

/// <summary>
/// Which names of health care providers the lists behind a count may show (ADR-0083; owner, 2026-12-11: legal entities
/// only). A practice named after its doctor ("CMI DR. …", "Cabinet medical individual …", "DR. … SRL", "CABINET MEDICAL
/// POPESCU ANA SRL"), a sole trader (PFA, II, IF) or a civil medical company (SCM, usually its doctors' names) is shown
/// without a name, and so is any name with a common given name in it (not a saint's or a queen's: "SF. MARIA",
/// "REGINA MARIA"). A public hospital or institute named after a doctor of the past ("SPITALUL CLINIC DR. VICTOR BABEȘ")
/// keeps its name. Otherwise a name is kept when it shows a company's legal form (SRL, SA, …) or a public institution
/// or association; when it shows neither it is left out, except in a list of establishments (hospitals), whose names
/// are those of the establishments. A company named after its owner's surname alone cannot be told apart and keeps its
/// name. Used by the CNAS and ANMCS lists.
/// </summary>
public static partial class HealthProviderNames
{
    /// <summary>Words after which a given name is a saint's, a royal's or a place's ("ALBA IULIA"), not a provider's person.</summary>
    private static readonly HashSet<string> NotAPersonAfter = new(StringComparer.Ordinal)
    {
        "SF", "SFANTUL", "SFANTU", "SFINTU", "SFANTA", "SFINTII", "SFINTILOR", "SAINT", "ST", "REGINA", "REGELE", "PRINCIPESA", "SANCTA", "SANCTUS", "ALBA",
    };

    /// <summary>Common Romanian and Hungarian given names (name keys).</summary>
    private static readonly HashSet<string> GivenNames = new(StringComparer.Ordinal)
    {
        "ADELA", "ADINA", "ADRIAN", "ADRIANA", "ALEXANDRA", "ALEXANDRU", "ALIN", "ALINA", "AMALIA", "ANA", "ANCA", "ANDRA", "ANDRAS",
        "ANDREEA", "ANDREI", "ANGELA", "ANISOARA", "ANTONIA", "ANUTA", "ATTILA", "AURA", "AUREL", "AURELIA", "AURELIAN", "BIANCA", "BOGDAN",
        "CAMELIA", "CARMEN", "CATALIN", "CATALINA", "CIPRIAN", "CLAUDIA", "CLAUDIU", "CONSTANTIN", "CORINA", "CORNEL", "CORNELIA",
        "CORNELIU", "COSMIN", "COSTEL", "CRISTIAN", "CRISTIANA", "CRISTINA", "CSABA", "DAN", "DANA", "DANIEL", "DANIELA", "DELIA", "DENISA",
        "DIANA", "DOINA", "DORIN", "DORINA", "DUMITRU", "ELENA", "ELISABETA", "EMIL", "EMILIA", "ENIKO", "ERIKA", "EUGEN", "EUGENIA",
        "FELICIA", "FERENC", "FLAVIU", "FLORENTINA", "FLORICA", "FLORIN", "FLORINA", "GABRIEL", "GABRIELA", "GEORGE", "GEORGETA",
        "GEORGIANA", "GHEORGHE", "HELGA", "HORIA", "ILDIKO", "ILEANA", "ION", "IOAN", "IOANA", "IONEL", "IONELA", "IONUT", "IRINA",
        "ISTVAN", "IULIA", "IULIAN", "IULIANA", "JANOS", "JOZSEF", "KATALIN", "LACRAMIOARA", "LASZLO", "LAURA", "LAURENTIU", "LAVINIA",
        "LENUTA", "LEVENTE", "LIDIA", "LILIANA", "LIVIA", "LIVIU", "LUCIA", "LUCIAN", "LUMINITA", "MADALINA", "MAGDALENA", "MANUELA", "MARCEL",
        "MARIA", "MARIAN", "MARIANA", "MARIN", "MARINELA", "MARIOARA", "MARIUS", "MELINDA", "MIHAELA", "MIHAI", "MIHAIL", "MIRCEA", "MIRELA",
        "MONICA", "NARCISA", "NICOLETA", "NICOLAE", "NICUSOR", "OANA", "OCTAVIAN", "OTILIA", "OVIDIU", "PAUL", "PAULA", "PETRU", "PETRUTA",
        "RADU", "RALUCA", "RAMONA", "RAZVAN", "RODICA", "ROXANA", "SANDA", "SANDOR", "SEBASTIAN", "SERGIU", "SILVIA", "SILVIU", "SIMONA",
        "SORIN", "SORINA", "STEFAN", "STEFANIA", "TEODOR", "TEODORA", "TIBERIU", "TIBOR", "TUDOR", "VALENTIN", "VALENTINA", "VALERIA",
        "VASILE", "VERONICA", "VICTOR", "VICTORIA", "VIOREL", "VIORICA", "VLAD", "ZOLTAN", "ZSUZSA",
    };

    /// <summary>The name to publish, as the source writes it (trimmed), or null.</summary>
    /// <param name="name">The provider's name in the source.</param>
    /// <param name="establishments">True when every record of the list is an establishment with beds (a hospital list).</param>
    public static string? Published(string? name, bool establishments = false)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Trim() is "-" or "N/A")
        {
            return null;
        }

        var text = name.Trim();
        var key = NameNormalizer.Key(text);
        var company = CompanyRegex().IsMatch(key);
        if (!company && PublicInstitutionRegex().IsMatch(key))
        {
            return text;
        }

        if (PersonRegex().IsMatch(key) || HasGivenName(key))
        {
            return null;
        }

        return company || InstitutionRegex().IsMatch(key) || establishments ? text : null;
    }

    /// <summary>True when a word of the name key is a common given name not preceded by a saint's or royal title or "ALBA".</summary>
    public static bool HasGivenName(string key)
    {
        ArgumentNullException.ThrowIfNull(key);
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return words.Where((w, i) => GivenNames.Contains(w) && (i == 0 || !NotAPersonAfter.Contains(words[i - 1]))).Any();
    }

    /// <summary>
    /// The name of a public body as the source writes it (a ministry, a county or town council or mayor's office, a
    /// university, an archdiocese), or null: an owner that is a company, an association or a person is never shown.
    /// </summary>
    public static string? PublicBody(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return null;
        }

        var key = NameNormalizer.Key(name);
        return PublicBodyRegex().IsMatch(key) && !CompanyRegex().IsMatch(key) && !PersonRegex().IsMatch(key) ? name.Trim() : null;
    }

    // Keys come from NameNormalizer.Key: upper case, no diacritics, punctuation as spaces ("S.R.L." → "S R L").
    // NonBacktracking matches in time linear in the key, so these need no match timeout: a timeout only measures wall
    // time and fired on a CPU-starved machine (a parallel build) though the patterns are plain word alternations.
    [GeneratedRegex(@"\b(SRL|S R L|SRLD|SRL D|S R L D|SA|S A|SNC|S N C|SCS|S C S|SC|S C|SOCIETATEA COMERCIALA|COMPANIA|REGIA)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex CompanyRegex();

    [GeneratedRegex(@"\b(DR|DOCTOR|DOCTORUL|MEDIC|PROF|CMI|C M I|CMF|CMMF|CMD|CMS|CM|SCM|S C M|CAB|CABINET|INDIVIDUAL|IND|MED GEN|PFA|P F A|II|I I|IF|I F|PERSOANA FIZICA|SOCIETATE CIVILA|SOCIETATEA CIVILA)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex PersonRegex();

    [GeneratedRegex(@"^(IP )?(SPITALUL|SPITAL|INSTITUTUL|SANATORIUL|PREVENTORIUL)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex PublicInstitutionRegex();

    [GeneratedRegex(@"\b(MINISTERUL|CONSILIUL|PRIMARIA|UAT|MUNICIPIUL|ORASUL|COMUNA|DIRECTIA|ADMINISTRATIA|UNIVERSITATEA|ACADEMIA|INSPECTORATUL|AGENTIA|ARHIEPISCOPIA|EPISCOPIA|MITROPOLIA|PATRIARHIA|CASA NATIONALA)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex PublicBodyRegex();

    [GeneratedRegex(@"\b(SPITALUL|SPITAL|INSTITUTUL|SANATORIUL|SANATORIU|PREVENTORIUL|SERVICIUL|UNIVERSITATEA|DIRECTIA|PRIMARIA|CONSILIUL|MINISTERUL|INSPECTORATUL|AGENTIA|ADMINISTRATIA|ASOCIATIA|FUNDATIA|FEDERATIA|PAROHIA|ARHIEPISCOPIA|EPISCOPIA|COOPERATIVA|CRUCEA ROSIE|UNITATEA ADMINISTRATIV)\b", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex InstitutionRegex();
}
