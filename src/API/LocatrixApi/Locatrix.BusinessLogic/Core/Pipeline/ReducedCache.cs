using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// What a builder reduced large source files to (per place, per category), kept on disk between builds (ADR-0049):
/// <c>data/raw/_computed/&lt;dataset-id&gt;/&lt;key&gt;.bin</c> through <see cref="IComputeCache"/>, one entry per dataset
/// (a new key replaces the old one; <c>--refresh</c> empties the folder). The key is the SHA-256 of the reducing code's
/// hash and the raw files' SHA-256 values, both of which are also in the step's fingerprint (ADR-0038: the dataset code
/// group and every source file of the step), so a kept step and a reused reduction never disagree: a new file or new
/// reducing code changes both the fingerprint (the step runs) and the key (the files are reduced again).
/// </summary>
public static class ReducedCache
{
    /// <summary>Changes when the entry's layout changes, so every reduction is computed again.</summary>
    public const string Format = "reduced 1";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>The entry key (hex, 64 characters) of a reduction by code <paramref name="codeHash"/> of files with these SHA-256 values.</summary>
    public static string Key(string codeHash, IEnumerable<string> fileSha256s)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(codeHash);
        ArgumentNullException.ThrowIfNull(fileSha256s);
        var text = new StringBuilder().Append(Format).Append('\n').Append("code\t").Append(codeHash).Append('\n');
        foreach (var sha in fileSha256s)
        {
            text.Append("file\t").Append(sha).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }

    /// <summary>
    /// The reduction of <paramref name="key"/>: from the disk cache when it holds that key, else computed by
    /// <paramref name="reduce"/> and stored. Where it came from (and how long it took) goes to <paramref name="issues"/>;
    /// an entry that cannot be read is computed again (reported). Without a cache it is always computed.
    /// </summary>
    public static T GetOrCompute<T>(IComputeCache? cache, string datasetId, string key, Func<T> reduce, IssueLog issues)
        where T : class
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(datasetId);
        ArgumentException.ThrowIfNullOrWhiteSpace(key);
        ArgumentNullException.ThrowIfNull(reduce);
        ArgumentNullException.ThrowIfNull(issues);
        if (cache?.OpenRead(datasetId, key) is { } stream)
        {
            try
            {
                using (stream)
                {
                    if (JsonSerializer.Deserialize<Entry<T>>(stream, Json) is { Value: { } stored } entry)
                    {
                        issues.Info(IssueCodes.CacheReused, string.Create(CultureInfo.InvariantCulture,
                            $"Source files reduced once, read from the disk cache (key {key[..12]}): computed {entry.ComputedAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC in {entry.Seconds:F0} s (ADR-0049)."), datasetId);
                        return stored;
                    }
                }
            }
            catch (JsonException ex)
            {
                issues.Warning(IssueCodes.CacheReused, $"The disk cache entry {key[..12]} could not be read ({ex.Message}); the files are reduced again.", datasetId);
            }
        }

        var timer = Stopwatch.StartNew();
        var value = reduce();
        var seconds = timer.Elapsed.TotalSeconds;
        if (cache is not null)
        {
            cache.Write(datasetId, key, s => JsonSerializer.Serialize(s, new Entry<T>(DateTimeOffset.UtcNow, seconds, value), Json));
            issues.Info(IssueCodes.CacheReused, string.Create(CultureInfo.InvariantCulture,
                $"Source files reduced in {seconds:F0} s and written to the disk cache (key {key[..12]}) for the next builds (ADR-0049)."), datasetId);
        }

        return value;
    }

    private sealed record Entry<T>(DateTimeOffset ComputedAt, double Seconds, T? Value);
}
