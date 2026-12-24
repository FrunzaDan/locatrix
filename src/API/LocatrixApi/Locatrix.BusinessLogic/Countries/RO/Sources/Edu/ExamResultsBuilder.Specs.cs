using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>The two exams' specs (packages, file layouts, indicators) and the builders made from them.</summary>
public sealed partial class ExamResultsBuilder
{
    /// <summary>The derived levels of every exam indicator (county and country).</summary>
    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    private const string NationalEvaluationId = "ro-national-evaluation";
    private const string BaccalaureateId = "ro-baccalaureate";

    /// <summary>The candidates who reached the mark and those present, behind a percentage (ADR-0103).</summary>
    private static IndicatorCounts Counts(string dataset, string count, string of) => new(new CountRef(dataset, count), new CountRef(dataset, of), 100);

    /// <summary>Evaluarea Națională (end of grade 8): enrolment, attendance, mean final average, share with at least 5.</summary>
    public static ExamResultsBuilder NationalEvaluation(IRawStore raw, IComputeCache? cache = null) => new(raw, NationalEvaluationSpec, cache);

    /// <summary>Bacalaureat, sessions 1 (June–July) and 2 (August): enrolment, attendance, candidates passed and the pass rate.</summary>
    public static ExamResultsBuilder Baccalaureate(IRawStore raw, IComputeCache? cache = null) => new(raw, BaccalaureateSpec, cache);

    public static ExamSpec NationalEvaluationSpec { get; } = new(
        NationalEvaluationId,
        "Evaluarea Națională",
        "National evaluation (grade 8): results per municipality (UAT)",
        "Results of the Evaluarea Națională at the end of grade 8 (Romanian, mathematics and, for minority-language schools, the mother tongue) per municipality, town and commune, by the location of the candidates' schools: candidates, the mean final average and the share with an average of at least 5, from the Ministry of Education's pseudonymised candidate records. County and national values are computed by Clar from the counts.",
        ["education", "exams", "evaluarea nationala", "grade 8", "uat"],
        ["evaluare", "evaluarea"],
        [
            new("Evaluarea Națională",
                title => NameNormalizer.Key(title).Contains("EVALUARE", StringComparison.Ordinal) && NameNormalizer.Key(title).Contains("NATIONAL", StringComparison.Ordinal),
                ExamFileParser.NationalEvaluationLayouts,
                ExamFileParser.ParseNationalEvaluation,
                [
                    new(new IndicatorDefinition("en_candidates_enrolled", "Candidates enrolled",
                        "Grade 8 graduates enrolled for the Evaluarea Națională at a school in the area.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Enrolled),
                    new(new IndicatorDefinition("en_candidates_present", "Candidates present",
                        "Enrolled candidates who sat every test and so have a final average (absent or eliminated at any test: no average).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Present),
                    new(new IndicatorDefinition("en_candidates_average_5", "Candidates with an average of at least 5",
                        "Present candidates whose final average (after appeals) is 5 or more.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Present, t => t.Passed),
                    new(new IndicatorDefinition("en_share_average_5", "Share of candidates with an average of at least 5",
                        "Candidates with a final average of 5 or more, as a share of the candidates present (the Ministry's measure).", "%", Aggregation.None, 1, Derived,
                        Direction: IndicatorDirection.HigherIsBetter,
                        Counts: Counts(NationalEvaluationId, "en_candidates_average_5", "en_candidates_present")),
                        ExamBase.Present, t => 100.0 * t.Passed / t.Present),
                    new(new IndicatorDefinition("en_mean_average", "Mean final average",
                        "Mean of the present candidates' final averages (after appeals), on the 1–10 scale.", "points (1–10)", Aggregation.None, 2, Derived,
                        Direction: IndicatorDirection.HigherIsBetter),
                        ExamBase.Present, t => t.GradeSum / t.Present),
                ],
                Required: true),
        ],
        [
            "Final average (MEDIA): the mean of the final grades (NOTA FINALA, i.e. after appeals) in Romanian, mathematics and, where taken, the mother tongue, cut to 2 decimals without rounding; the file gives it only for candidates present at every test (checked on every record).",
            "\"Present\" follows the Ministry: candidates who sat every test (2026: 143,251 of 148,268 enrolled, edu.ro).",
            "2014: the file (package evaluare-2014, CC BY 4.0) names the county, not the school, and lists only the candidates with an average (MEDIA EN, not stated to be after appeals): county and national values only, and no candidates enrolled. The OGL-ROU-1.0 package of 2014 links only to date.edu.ro, which did not answer (2026-12-03).",
            "Direction: a higher share of averages of at least 5 and a higher mean are better: they measure how many pupils reach the level the national exam sets; compared with the national value. Counts have no direction.",
        ]);

    public static ExamSpec BaccalaureateSpec { get; } = new(
        BaccalaureateId,
        "Bacalaureat",
        "Baccalaureate: results per municipality (UAT)",
        "Results of the Bacalaureat per municipality, town and commune, by the location of the candidates' high schools, for the first (June–July) and the second (August) session separately: candidates enrolled, present and passed, and the pass rate, from the Ministry of Education's pseudonymised candidate records. County and national values are computed by Clar from the counts.",
        ["education", "exams", "bacalaureat", "high school", "uat"],
        ["bacalaureat"],
        [
            new("Bacalaureat session 1", IsFirstSessionBaccalaureate, ExamFileParser.BaccalaureateLayouts, ExamFileParser.ParseBaccalaureate,
                [
                    new(new IndicatorDefinition("bac_candidates_enrolled", "Candidates enrolled",
                        "Candidates enrolled for the first session of the Bacalaureat from a high school in the area (current and earlier graduating classes).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Enrolled),
                    new(new IndicatorDefinition("bac_candidates_present", "Candidates present",
                        "Enrolled candidates not absent; candidates eliminated for fraud attempts count as present, as in the Ministry's figures.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Present),
                    new(new IndicatorDefinition("bac_candidates_passed", "Candidates passed",
                        "Present candidates with the final status \"Promovat\" (after appeals).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Present, t => t.Passed),
                    new(new IndicatorDefinition("bac_pass_rate", "Pass rate",
                        "Candidates passed as a share of the candidates present, eliminated ones included (the Ministry's definition).", "%", Aggregation.None, 1, Derived,
                        Direction: IndicatorDirection.HigherIsBetter,
                        Counts: Counts(BaccalaureateId, "bac_candidates_passed", "bac_candidates_present")),
                        ExamBase.Present, t => 100.0 * t.Passed / t.Present),
                ],
                Required: true),
            new("Bacalaureat session 2", IsSecondSessionBaccalaureate, ExamFileParser.BaccalaureateLayouts, ExamFileParser.ParseBaccalaureate,
                [
                    new(new IndicatorDefinition("bac_s2_candidates_enrolled", "Session 2: candidates enrolled",
                        "Candidates enrolled for the second (August) session of the Bacalaureat from a high school in the area: mostly candidates who failed or missed session 1, and some who sit the exam for the first time.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Enrolled),
                    new(new IndicatorDefinition("bac_s2_candidates_present", "Session 2: candidates present",
                        "Session 2 candidates not absent; eliminated candidates count as present.", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Enrolled, t => t.Present),
                    new(new IndicatorDefinition("bac_s2_candidates_passed", "Session 2: candidates passed",
                        "Present session 2 candidates with the final status \"Promovat\" (after appeals).", "candidates", Aggregation.Sum, 0, Derived),
                        ExamBase.Present, t => t.Passed),
                    new(new IndicatorDefinition("bac_s2_pass_rate", "Session 2: pass rate",
                        "Session 2 candidates passed as a share of those present, eliminated ones included. Not comparable with the session 1 rate: session 2 candidates are mostly those who failed before.", "%", Aggregation.None, 1, Derived,
                        Direction: IndicatorDirection.HigherIsBetter,
                        Counts: Counts(BaccalaureateId, "bac_s2_candidates_passed", "bac_s2_candidates_present")),
                        ExamBase.Present, t => 100.0 * t.Passed / t.Present),
                ],
                Required: false,
                LinkedPart: "Bacalaureat session 1"),
        ],
        [
            "Sessions 1 (June–July) and 2 (August) are published as separate indicators and never added: a candidate of both sessions counts once in each. Candidate codes do link the two sessions of a year (2025: 18,759 of 30,279 session 2 codes are in session 1, all with the same school, class, specialisation and graduating class; all but 2 belong to candidates who did not pass the first session), but 38 % of session 2 candidates have no session 1 record, so a combined rate is not published.",
            "Status is the final result after appeals; \"Promovat\" needs at least 5 in every written test and an average of at least 6 (checked on every record). The pass rate follows the Ministry: \"rata de promovare se calculează din totalul candidaților prezenți, incluzând în această categorie și candidații eliminați\" (edu.ro, 2026).",
            "All graduating classes are counted (the current one and earlier ones), as in the Ministry's headline rate.",
            "No mean grade is published: the file gives an average only for candidates who passed.",
            "Direction: a higher pass rate is better: it is the share of candidates who obtain the diploma; compared with the national value. Counts have no direction.",
        ]);

}
