using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>A step that publishes one file per country, which the catalog's country entry names (representation, timetables).</summary>
public interface ICountryFileStep
{
    /// <summary>The country entry naming the step's file of that country when one is published; otherwise unchanged.</summary>
    CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher);
}
