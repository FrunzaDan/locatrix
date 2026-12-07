using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>
/// The sources of the static GTFS feeds (ADR-0054, wave 17 G): one <see cref="SourceInfo"/> per feed, declared in the
/// <c>gtfs-static</c> spec files with its licence, so no city is named in C#. Checked 2026-12-05: TPBI's
/// gtfs.tpbi.ro states no licence (its index page names only the association) and tpbi.ro's "Termeni și Condiții" grant
/// none ("Conținutul … este proprietatea TPBI sau a părții care îl furnizează și este protejat de legislația privind
/// proprietatea intelectuală"); external.gtfs.ro (the GTFS Inspector that hosts the other cities' feeds) and gtfs.ro
/// show no licence or terms text. Each is recorded as "licence not stated" and used on the owner's rule O16, commercial
/// use unconfirmed (Locatrix is non-commercial for now); only counts per place are published, never the feeds.
/// </summary>
public static class GtfsFeedSources
{
    /// <summary>Every feed of every <c>gtfs-static</c> spec, in file order (listed in <c>SourceRegistry.All</c> through <see cref="GtfsModule.SpecSources"/>).</summary>
    public static IReadOnlyList<SourceInfo> Of(DatasetSpecs specs)
    {
        ArgumentNullException.ThrowIfNull(specs);
        return [.. specs.Of<GtfsStaticSpec>().SelectMany(s => s.Feeds).Select(f => f.Source)];
    }
}
