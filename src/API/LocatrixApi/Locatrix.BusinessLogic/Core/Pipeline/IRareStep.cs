namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// Marks a dataset or overlay builder whose source changes rarely and whose build is heavy (owner, 2026-12-04; ADR-0038):
/// the flood zones (IGSU's 966 MB zip) and the protected areas (the Natura 2000 package). A plain <c>build</c> keeps it by
/// its fingerprint like any step. <c>build --changed</c> decides it by its probed sources alone (the CKAN package that
/// holds the file): the requests nothing can date (the UAT polygons, checked by the fingerprint) do not make it "unknown",
/// so a weekly <c>--changed</c> run does not download the file again unless a new release was published.
/// <c>--force</c> and <c>--only &lt;id&gt;</c> rebuild it on request.
/// </summary>
public interface IRareStep;
