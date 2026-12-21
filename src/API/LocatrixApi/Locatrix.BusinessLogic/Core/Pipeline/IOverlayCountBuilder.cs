using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>An overlay as published by this or an earlier build: its catalog entry and every feature's properties.</summary>
/// <param name="Features">Each feature's properties (<c>id</c>, <c>name</c> and the declared ones); values are strings, doubles or null.</param>
public sealed record PublishedOverlay(OverlayInfo Info, IReadOnlyList<IReadOnlyDictionary<string, object?>> Features);

/// <summary>
/// A derived dataset computed from a published overlay instead of published datasets (ADR-0045). Its
/// <see cref="IDerivedDatasetBuilder.InputDatasetIds"/> is the overlay id, so <c>--only &lt;overlay&gt;</c> rebuilds it
/// (ADR-0034) and its fingerprint holds the overlay's <see cref="StepFingerprint.OverlayPart"/> (ADR-0038); after the overlays, the runner asks the
/// builder to read the published overlay (<see cref="ReadFeatures"/>), then calls
/// <see cref="Build(PublishedOverlay, GeographyReference, IssueLog)"/>.
/// </summary>
public interface IOverlayCountBuilder : IDerivedDatasetBuilder
{
    string OverlayId { get; }

    /// <summary>The features' properties of the published overlay the builder counts (its GeoJSON or its tiles).</summary>
    /// <param name="read">Reads a published file (relative path), null when it does not exist.</param>
    IReadOnlyList<IReadOnlyDictionary<string, object?>> ReadFeatures(OverlayInfo overlay, Func<string, byte[]?> read);

    DatasetBuildOutput Build(PublishedOverlay overlay, GeographyReference geography, IssueLog issues);
}
