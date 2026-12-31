using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// The rows a dataset publishes and the hash its version ends with (ADR-0009). The hash is fed row by row; it must stay
/// the hash of the credits and the whole list of rows as the serializer writes them, or every dataset gets a new version.
/// </summary>
public class ObservationRowsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    private static readonly ArtifactCredits Credits = new("© Sursă & \"alta\"", null, [], [new CreditContent("dataset", "x", "Școli", null, ["ins"], null)], "Fără garanție.");

    /// <summary>Numbers in every form the serializer has: exponents, negative zero, the smallest and largest, 17 digits.</summary>
    private static readonly double[] Numbers =
    [
        0, -0.0, 1, -1, 0.1, 0.1 + 0.2, 1.0 / 3, -2.5, 1e-4, 1e-5, 1e-7, 123456789012.25, 1e14, 1e15, 1e16, 1e21, 1e22, 123456789012345680, 9007199254740993,
        double.Epsilon, -double.Epsilon, 2.2250738585072014E-308, double.MaxValue, double.MinValue, 100, 1200000,
    ];

    [Fact]
    public void The_hash_is_that_of_the_whole_list_as_the_serializer_writes_it()
    {
        var plain = Numbers.Select((v, i) => new Observation("i", $"RO_{i}", "2024", v)).ToList();
        AssertHash(plain);
        AssertHash([.. plain, new("i", "RO_x", "2024-Q1", 3, "p"), new("i", "RO_y", "2024-06", 4, ""), new("i", "RO_z", "2025-2026", 5, "e<ș>")]);
        AssertHash([new("ăâîșț", "Ț \"q\" \\ / & ' + < > `", "2024\n\t\u0001\u007f\u2028", 1), new("日本 \U0001F600", "é\ud800x", "", 2)]);
        AssertHash([]);
    }

    [Fact]
    public void The_hash_of_a_list_longer_than_one_piece_is_that_of_the_whole_list()
    {
        // About 3 MB of rows, and one row alone longer than a piece.
        var many = Enumerable.Range(0, 60_000).Select(i => new Observation("indicator_ș", $"RO_{i}", "2024", i / 7.0, i % 1000 == 0 ? "p" : null)).ToList();
        AssertHash(many);
        many.Insert(30_000, new Observation(new string('ț', 100_000), "RO", "2024", 1));
        AssertHash(many);
    }

    [Fact]
    public void Another_value_flag_or_order_is_another_hash()
    {
        Observation[] rows = [new("a", "RO", "2024", 0), new("b", "RO", "2024", 1)];
        var hash = ArtifactVersion.ContentHash(Credits, rows);
        Assert.NotEqual(hash, ArtifactVersion.ContentHash(Credits, [rows[0] with { Value = -0.0 }, rows[1]]));
        Assert.NotEqual(hash, ArtifactVersion.ContentHash(Credits, [rows[0], rows[1] with { Flag = "p" }]));
        Assert.NotEqual(hash, ArtifactVersion.ContentHash(Credits, [rows[1], rows[0]]));
        Assert.NotEqual(hash, ArtifactVersion.ContentHash(Credits, rows, "[]"u8.ToArray()));
    }

    [Fact]
    public void Repeated_observations_keep_the_first_given_and_each_other_is_a_warning_in_order()
    {
        var issues = new IssueLog();
        Observation[] given =
        [
            new("b", "RO_2", "2024", 1), new("a", "RO_1", "2024", 2, "p"), new("b", "RO_2", "2024", 3), new("a", "RO_1", "2023", 4),
            new("a", "RO_1", "2024", 2), new("b", "RO_2", "2024", 1), new("a", "RO_10", "2024", 5), new("B", "RO_2", "2024", 6),
            // The same period or place next to each other is no repeat.
            new("c", "RO_10", "2024", 7), new("c", "RO_1", "2024", 8),
        ];

        var kept = ObservationRows.Deduplicate(given, issues);

        Assert.Equal([given[7], given[3], given[1], given[6], given[0], given[9], given[8]], kept);
        Assert.All(issues.Issues, i => Assert.Equal((IssueSeverity.Warning, IssueCodes.DuplicateObservation), (i.Severity, i.Code)));
        Assert.Equal(
            ["Duplicate observation a/RO_1/2024; first kept.", "Duplicate observation b/RO_2/2024; first kept.", "Duplicate observation b/RO_2/2024; first kept."],
            issues.Issues.Select(i => i.Message));
        Assert.Empty(ObservationRows.Deduplicate([], issues));
    }

    /// <summary>The hash as it was first made: every row an array, the list serialized whole.</summary>
    private static void AssertHash(IReadOnlyList<Observation> observations)
    {
        var flagged = observations.Any(o => o.Flag is not null);
        var rows = observations.Select(o => flagged
            ? new object?[] { o.IndicatorId, o.GeoId, o.Period, o.Value, o.Flag }
            : [o.IndicatorId, o.GeoId, o.Period, o.Value]).ToList();
        foreach (var items in new[] { null, Encoding.UTF8.GetBytes("""[{"indicator":"i"}]""") })
        {
            byte[] whole = [.. JsonSerializer.SerializeToUtf8Bytes(Credits, Json), .. JsonSerializer.SerializeToUtf8Bytes(rows, Json), .. items ?? []];
            Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(whole))[..8], ArtifactVersion.ContentHash(Credits, observations, items));
        }
    }
}
