using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// The municipalities where INS counts a hospital: the values <c>ro-health-units-uat</c> publishes, read by the same
/// builder from the same stored answers. Its problems are reported with that dataset, not again here.
/// </summary>
public sealed class TempoHospitalRegister(TempoClient tempo, DatasetSpecs specs) : IFacilityRegister, IRomaniaSpecific
{
    public const string CountDataset = "ro-health-units-uat";
    public const string CountIndicator = "hospitals";

    public string Facility => "hospital";

    public async Task<FacilityPlaces> LoadAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var own = new BuildContext(context.Raw, context.Geography, new IssueLog(), context.Country);
        var output = await new TempoLocalityBuilder(tempo, specs.Spec<TempoLocalitySpec>(CountDataset)).BuildAsync(own, ct);
        var municipalities = context.Geography.AtLevel(GeoLevels.Lau).Select(g => g.Id).ToHashSet(StringComparer.Ordinal);
        var counts = output.Observations.Where(o => o.IndicatorId == CountIndicator && municipalities.Contains(o.GeoId)).ToList();
        if (counts.Count == 0)
        {
            throw new InvalidDataException($"{CountDataset} has no {CountIndicator} by municipality: the mapped hospitals cannot be checked.");
        }

        var latest = counts.Max(o => o.Period)!;
        return new FacilityPlaces(
            counts.Where(o => o.Period == latest && o.Value > 0).Select(o => o.GeoId).ToHashSet(StringComparer.Ordinal),
            context.Country.StatisticsOffice, latest, TempoClient.SourceId, output.Dataset.SourceUrls);
    }
}
