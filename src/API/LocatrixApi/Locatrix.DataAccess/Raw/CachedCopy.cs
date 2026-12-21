using System.Globalization;
using System.Net.Http.Headers;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.DataAccess.Remote;

namespace Locatrix.DataAccess.Raw;

/// <summary>
/// The metadata kept next to a cached file (<c>&lt;entry&gt;.json</c>). <paramref name="LastModified"/> and
/// <paramref name="ETag"/> are the server's; null when it sent none or the file was cached before they were kept.
/// </summary>
internal sealed record RawMeta(
    string Url, string? Body, string Sha256, DateTimeOffset RetrievedAt, long Length, string? LastModified = null, string? ETag = null);

/// <summary>
/// A cached GET that <c>build --changed</c> asks its server about before downloading it again: the validators to send, and
/// whether an answer's headers say the server still has this very file. Only a positive sign keeps the copy; an answer that
/// says nothing, or contradicts itself, is downloaded.
/// </summary>
internal sealed partial record CachedCopy(RawFile File, RawMeta Meta, long Length)
{
    /// <summary>
    /// How much earlier than our download a <c>Last-Modified</c> must be to date a copy cached without one. A day covers
    /// a wrong server clock (dpfbl.mdrap.ro ran 2 h 41 min ahead on 2026-12-21), a local time sent as GMT and a CDN
    /// that still served the old file for a while.
    /// </summary>
    public static readonly TimeSpan SafetyMargin = TimeSpan.FromDays(1);

    public void AddValidators(HttpRequestHeaders headers)
    {
        if (Meta.ETag is { } etag && EntityTagHeaderValue.TryParse(etag, out var tag))
        {
            headers.IfNoneMatch.Add(tag);
        }

        if (File.LastModified is { } modified &&
            DateTimeOffset.TryParse(modified, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date))
        {
            headers.IfModifiedSince = date;
        }
    }

    /// <summary>
    /// Whether an HTTP 304 is about this copy. With an ETag sent, it is (RFC 9110: the server then ignores the date). With
    /// only a date sent, 304 means "not modified since", which is also true of a file replaced by one with an older date:
    /// the answer must repeat our date. A date that differs from ours, without our ETag, is another file.
    /// </summary>
    public bool IsConfirmedBy(HttpResponseMessage notModified)
    {
        if (Meta.ETag is not null && StrongETag(notModified) == Meta.ETag)
        {
            return true;
        }

        return HttpRemoteFiles.LastModifiedOf(notModified) is { } modified ? modified == File.LastModified : Meta.ETag is not null;
    }

    /// <summary>
    /// Whether an HTTP 200, by its headers alone, is about to send this very file (data.gov.ro answers 200 for its larger
    /// files whatever validators are sent). A length that differs always means another file. Then the same strong ETag or
    /// the same <c>Last-Modified</c> means the same file.
    /// </summary>
    /// <remarks>
    /// ASSUMPTION for a copy cached before dates were kept: a file whose <c>Last-Modified</c> is more than
    /// <see cref="SafetyMargin"/> before our download has not changed since then, so our copy is that version. It is wrong
    /// only if the file was replaced after our download by one of the same length that kept an older date.
    /// </remarks>
    public bool IsStillServedBy(HttpResponseMessage ok)
    {
        var modified = HttpRemoteFiles.LastModifiedOf(ok);
        if ((ok.Content.Headers.ContentLength ?? Length) != Length || (LengthInETag(ok, modified) ?? Length) != Length)
        {
            return false;
        }

        if (Meta.ETag is not null && StrongETag(ok) == Meta.ETag)
        {
            return true;
        }

        return modified is not null && (File.LastModified is { } known
            ? modified == known
            : ok.Content.Headers.LastModified!.Value + SafetyMargin <= File.RetrievedAt);
    }

    /// <summary>The metadata with the validators this answer taught us (the SHA-256 and retrieval time stay).</summary>
    public RawMeta Learned(HttpResponseMessage response) => Meta with
    {
        LastModified = HttpRemoteFiles.LastModifiedOf(response) ?? Meta.LastModified,
        ETag = StrongETag(response) ?? Meta.ETag,
    };

    /// <summary>The ETag with its quotes when it is a strong one (the same bytes); a weak one promises less, so it is not used.</summary>
    public static string? StrongETag(HttpResponseMessage response) => response.Headers.ETag is { IsWeak: false, Tag: { } tag } ? tag : null;

    /// <summary>
    /// The file length inside an ETag made of date and length: data.gov.ro's <c>"1624631333.95-378541920"</c> (decimal; it
    /// sends no <c>Content-Length</c>) and nginx's <c>"64776e32-bbe00"</c> (hexadecimal). Null for any other ETag: the
    /// first part must be the answer's own <c>Last-Modified</c> second.
    /// </summary>
    internal static long? LengthInETag(HttpResponseMessage response, string? modified)
    {
        if (modified is null || response.Headers.ETag?.Tag is not { } tag)
        {
            return null;
        }

        var second = response.Content.Headers.LastModified!.Value.ToUnixTimeSeconds();
        if (DecimalETag().Match(tag) is { Success: true } dec)
        {
            return long.TryParse(dec.Groups["date"].Value, CultureInfo.InvariantCulture, out var date) && date == second
                && long.TryParse(dec.Groups["length"].Value, CultureInfo.InvariantCulture, out var length) ? length : null;
        }

        return HexETag().Match(tag) is { Success: true } hex
            && long.TryParse(hex.Groups["date"].Value, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var hexDate) && hexDate == second
            && long.TryParse(hex.Groups["length"].Value, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var hexLength) ? hexLength : null;
    }

    [GeneratedRegex(@"^""(?<date>\d+)\.\d+-(?<length>\d+)""$")]
    private static partial Regex DecimalETag();

    [GeneratedRegex(@"^""(?<date>[0-9a-f]{1,15})-(?<length>[0-9a-f]{1,15})""$")]
    private static partial Regex HexETag();
}
