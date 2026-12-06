namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// A registered step that reads datasets named in its own files (the two-source checks, ADR-0042): when the pipeline is
/// put together, its inputs are checked against every buildable dataset and indicator, so a bad input stops the build
/// at start-up, naming its file, as a bad ratio spec does.
/// </summary>
public interface IInputCheckedStep
{
    /// <summary>Throws when an input names a dataset or indicator no builder publishes.</summary>
    /// <param name="buildable">Every dataset the pipeline can build, with the indicator ids it can publish.</param>
    void CheckInputs(IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable);
}
