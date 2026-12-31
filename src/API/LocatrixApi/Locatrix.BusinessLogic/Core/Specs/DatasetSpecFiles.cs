using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Specs;

// The shapes shared by several kinds of spec file (ADR-0031); each kind's own file record sits next to its ISpecKind
// class (ADR-0060). Read strictly: an unknown member, a missing required member or a null where none is allowed fails
// the load. Members with a default value are optional. dataset-spec.schema.json describes the same shapes for people and
// editors; SpecSchemaTests keeps the two in step.
// Every indicator record also takes Kind ("observed", the default, or "modelled") and Scenario (required when
// modelled, refused otherwise): IndicatorKind, ADR-0041.

/// <param name="Option">The label of the matrix's first (category) dimension holding the indicator; absent when the matrix has no category dimension.</param>
/// <param name="Fixed">tempo-county only: dimension label → option label, read for this indicator in place of the file's <c>fixed</c> option (SCL109B's levels × forms cross).</param>
/// <param name="UnitOption">tempo-county only: the option of the unit dimension, for a matrix that writes some years in another unit (CDP104B: "Mii lei RON" from 2005); absent: the first.</param>
/// <param name="ContinuedBy">tempo-county only: the matrix INS continues this one with (FOM106E to 2024, FOM106H from 2024).</param>
/// <param name="PerUnitOf">tempo-county only: the indicator of the file this one is an average over (a yield over the crop's area): no value where that one is 0.</param>
public sealed record TempoIndicatorSpecFile(
    string Matrix,
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    string Aggregation,
    int Decimals,
    string? Option = null,
    string? Direction = null,
    string? Kind = null,
    string? Scenario = null,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null,
    IndicatorListingSpecFile? Listing = null,
    IReadOnlyDictionary<string, string>? Fixed = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null,
    string? UnitOption = null,
    TempoContinuationSpecFile? ContinuedBy = null,
    string? PerUnitOf = null);

/// <summary>
/// The matrix that continues an indicator from <paramref name="FromYear"/>: its years replace the first matrix's from then on,
/// and a year both give is compared in the build report. A change of method is stated apart, in <c>seriesBreaks</c>.
/// </summary>
/// <param name="Option">The label of the category option there; absent: the indicator's own.</param>
/// <param name="Fixed">The options of the other dimensions there, in place of the indicator's and the file's.</param>
public sealed record TempoContinuationSpecFile(string Matrix, int FromYear, string? Option = null, IReadOnlyDictionary<string, string>? Fixed = null);

/// <summary>
/// <see cref="IndicatorListing"/> (ADR-0084): the indicator counts things (units, institutions, enterprises) that its
/// source gives only as totals; <c>{}</c> says so, <c>{"related": …}</c> also names another dataset's list of the same
/// kind of thing. Only on a summed count that is not money.
/// </summary>
public sealed record IndicatorListingSpecFile(RelatedItemsSpecFile? Related = null);

/// <summary>As <see cref="RelatedItems"/>: a dataset id and one of its itemised indicators, checked when the catalog is put together.</summary>
public sealed record RelatedItemsSpecFile(string Dataset, string Indicator);

/// <summary>A cited target or limit (ADR-0057), as <see cref="CitedReference"/> with translatable label and citation.</summary>
public sealed record CitedReferenceSpecFile(double Value, LocalisedText Label, LocalisedText Citation, string Url, int? InForceFrom = null);

public sealed record SeriesBreakSpecFile(int Year, string Code, LocalisedText Label);

/// <summary>As <see cref="PlaceFlag"/>, with a translatable label.</summary>
public sealed record PlaceFlagSpecFile(
    IReadOnlyList<string> Places, IReadOnlyList<YearSpanSpecFile> Years, string Code, LocalisedText Label,
    IReadOnlyList<string>? Indicators = null, bool PlacesWithin = false);

public sealed record YearSpanSpecFile(int From, int To);

/// <summary>"pharmacy" / "pharmacies": the build report's words for the counted elements (English, not published in the catalog).</summary>
public sealed record OsmCountedSpecFile(string One, string Other);
