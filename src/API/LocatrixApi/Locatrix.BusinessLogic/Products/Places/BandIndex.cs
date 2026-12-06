using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>The band of each place by index; 0 = none.</summary>
internal sealed class BandIndex(int count)
{
    private readonly PopulationBand?[] _bands = new PopulationBand?[count];

    public void Set(int place, PopulationBand band) => _bands[place] = band;

    public PopulationBand? Band(int place) => _bands[place];

    public int IndexOf(int place) => _bands[place]?.Index ?? 0;
}
