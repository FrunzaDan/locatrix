namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// The phases of a build, in run order (ADR-0059): each phase reads what the earlier ones published. Steps of one phase
/// run in the order they are listed (registration order; derived datasets in build order).
/// </summary>
public enum PipelinePhase
{
    /// <summary>Each country's geography reference: everything depends on it; one failing stops the build.</summary>
    Geography,

    /// <summary>Boundary levels, one step per country and level (ADR-0034).</summary>
    Boundaries,

    /// <summary>Source datasets.</summary>
    Datasets,

    /// <summary>Map overlays (ADR-0013): before the derived datasets, which may count their points (ADR-0045).</summary>
    Overlays,

    /// <summary>Derived datasets (ratios, point counts), from what is published now.</summary>
    Derived,

    /// <summary>Place files (ADR-0037), one step per country.</summary>
    Places,

    /// <summary>Two-source checks (ADR-0042).</summary>
    Checks,

    /// <summary>Links found by the build (ADR-0058).</summary>
    Links,

    /// <summary>The elected officials' record (ADR-0048).</summary>
    Representation,

    /// <summary>The scheduled trains (ADR-0051).</summary>
    Timetables,

    /// <summary>Which places hold a timetable stop, from the files the timetable steps published.</summary>
    TimetableStops,

    /// <summary>Country content (ADR-0063): dashboard, level words and examples, checked against the build's datasets.</summary>
    Content,

    /// <summary>The catalog and its texts in every language (ADR-0029), over the whole catalog.</summary>
    CatalogTexts,
}
