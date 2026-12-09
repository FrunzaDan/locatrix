using System.Collections.Frozen;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>The one state a firm is counted in (ADR-0077), in order of precedence: the first that applies wins.</summary>
public enum OnrcState
{
    /// <summary>Struck off the register (<c>1084 radiată</c>).</summary>
    Removed,

    /// <summary>Insolvency, bankruptcy or judicial reorganisation (Laws 64/1995, 85/2006, 85/2014).</summary>
    Insolvency,

    /// <summary>Dissolution or liquidation (voluntary, judicial or by law).</summary>
    Dissolution,

    /// <summary>Activity interrupted for a time or suspended.</summary>
    Inactive,

    /// <summary>In operation (<c>1048 funcțiune</c>) and none of the above.</summary>
    Operating,

    /// <summary>No code of the five states above (a merger, a division, a parent in insolvency, no code at all).</summary>
    Other,
}

/// <summary>
/// ONRC's state codes (<c>N_STARE_FIRMA</c>, read 2026-12-09 from <c>nomenclatoare-03-12-2026</c>) grouped into the five
/// states of <see cref="OnrcState"/>. A firm has one or more codes in <c>OD_STARE_FIRMA</c>; it is counted in the first
/// state of the order removed → insolvency or bankruptcy → dissolution or liquidation → temporarily inactive → in
/// operation that one of its codes gives, else in "other". Every other code of the list is a mention (an expired seat,
/// an expired mandate, a seizure, a merger…) that does not decide a state; a code the list does not have is reported.
/// </summary>
public static class OnrcStates
{
    /// <summary>The bit of a firm's state mask for each state code group.</summary>
    public const byte RemovedBit = 1, InsolvencyBit = 2, DissolutionBit = 4, InactiveBit = 8, OperatingBit = 16, UnknownBit = 32;

    public static readonly FrozenSet<int> RemovedCodes = new[] { 1084 }.ToFrozenSet();

    /// <summary>Bankruptcy, insolvency (Laws 85/2014, 85/2006, 64/1995), judicial reorganisation and their suspensions.</summary>
    public static readonly FrozenSet<int> InsolvencyCodes = new[]
    {
        1057, 1070, 1073, 1083, 1105, 1106, 1107, 1108, 1114, 1116, 1118, 1119, 1121, 1123, 1135, 1136, 1137, 1138, 1139, 1144, 1147, 1148,
    }.ToFrozenSet();

    /// <summary>Dissolution (voluntary, judicial, by law) and liquidation.</summary>
    public static readonly FrozenSet<int> DissolutionCodes = new[]
    {
        1049, 1052, 1076, 1094, 1098, 1100, 1109, 1111, 1113, 1120, 1133, 1145,
    }.ToFrozenSet();

    /// <summary>Temporary interruption of activity and suspensions of activity.</summary>
    public static readonly FrozenSet<int> InactiveCodes = new[] { 1074, 1134, 1151, 1152, 1153 }.ToFrozenSet();

    /// <summary>In operation (<c>1048 funcțiune</c>; <c>1112</c> in operation under Law 359/2004).</summary>
    public static readonly FrozenSet<int> OperatingCodes = new[] { 1048, 1112 }.ToFrozenSet();

    /// <summary>The codes of the list that are mentions, not states (155 of the 197 codes of 2026-12-03).</summary>
    public static readonly FrozenSet<int> MentionCodes = new[]
    {
        1035, 1036, 1037, 1038, 1050, 1051, 1053, 1054, 1055, 1056, 1065, 1066, 1067, 1068, 1069, 1071, 1072, 1075, 1077, 1078, 1079,
        1080, 1081, 1082, 1085, 1086, 1087, 1088, 1089, 1090, 1091, 1093, 1097, 1099, 1101, 1102, 1103, 1104, 1110, 1115, 1117, 1122,
        1125, 1126, 1127, 1128, 1129, 1130, 1131, 1132, 1140, 1141, 1142, 1143, 1146, 1149, 1150, 2035, 2037, 2038, 2039, 2040, 2041,
        2042, 2043, 2044, 2045, 2046, 2047, 2048, 2049, 2050, 2051, 2052, 2053, 2054, 2055, 2056, 2057, 2060, 2062, 2065, 2066, 2067,
        2068, 2069, 2070, 2071, 2072, 2074, 2075, 2076, 2077, 2078, 2079, 2080, 2081, 2082, 2083, 2084, 2085, 2086, 2090, 2091, 2093,
        2097, 2098, 2099, 2100, 2101, 2102, 2103, 2104, 2105, 2106, 2107, 2108, 2109, 2110, 2112, 2114, 2115, 2118, 2119, 2120, 2121,
        2123, 2125, 2126, 2127, 2128, 2129, 2130, 2131, 2132, 2133, 2134, 2135, 2136, 2137, 2138, 2139, 2140, 2141, 2142, 2143, 2144,
        2145, 2146, 2147, 2148, 2149, 2150, 2151, 2152,
    }.ToFrozenSet();

    /// <summary>The precedence rule in words, for the dataset's notes.</summary>
    public const string PrecedenceNote =
        "A firm has one or more state codes in ONRC's OD_STARE_FIRMA (N_STARE_FIRMA names them). It is counted once, in the first of these states that one of its codes gives: removed (1084 radiată); insolvency or bankruptcy (1070 faliment, 1107 insolvență, 1139 and 1083 under Laws 85/2014 and 85/2006, 1057 judicial reorganisation, the Law 64/1995 codes and their suspensions); dissolution or liquidation (1049 dizolvare, 1052 lichidare, judicial and by-law dissolutions 1076, 1094, 1098, 1100, 1109, 1111, 1113, 1120, 1133, 1145); temporarily inactive (1074 întrerupere temporară de activitate, suspensions 1134, 1151, 1152, 1153); in operation (1048 funcțiune, 1112). A firm with none of these codes (a merger or division, a parent company in insolvency) is counted as other. The other 155 codes of the list (expired seat 2069, expired mandates, seizures, oppositions…) are mentions that do not decide a state.";

    /// <summary>The bit a state code sets (0 for a mention; <see cref="UnknownBit"/> for a code the list does not have).</summary>
    public static byte BitOf(int code) =>
        RemovedCodes.Contains(code) ? RemovedBit
        : InsolvencyCodes.Contains(code) ? InsolvencyBit
        : DissolutionCodes.Contains(code) ? DissolutionBit
        : InactiveCodes.Contains(code) ? InactiveBit
        : OperatingCodes.Contains(code) ? OperatingBit
        : MentionCodes.Contains(code) ? (byte)0
        : UnknownBit;

    /// <summary>The state of a firm from the OR of its codes' bits, by precedence.</summary>
    public static OnrcState StateOf(byte mask) =>
        (mask & RemovedBit) != 0 ? OnrcState.Removed
        : (mask & InsolvencyBit) != 0 ? OnrcState.Insolvency
        : (mask & DissolutionBit) != 0 ? OnrcState.Dissolution
        : (mask & InactiveBit) != 0 ? OnrcState.Inactive
        : (mask & OperatingBit) != 0 ? OnrcState.Operating
        : OnrcState.Other;
}
