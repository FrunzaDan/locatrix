namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// A code-built dataset's (or a points overlay's) declared checks (ADR-0055 amendment, wave 21): what a spec file's <c>checks</c> block gives a
/// spec-built dataset. The dataset step runs them with <c>SpecChecks.Run</c>
/// after the builder and before publishing, so issues and severities are the same; values are never changed.
/// </summary>
public interface IDeclaresChecks
{
    /// <summary>The checks of the builder's dataset or overlay (its id is the builder's); null: none declared.</summary>
    DatasetChecks? Checks { get; }
}
