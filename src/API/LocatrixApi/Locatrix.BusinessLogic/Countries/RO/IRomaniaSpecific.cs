using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Countries.RO.Geography;

namespace Locatrix.BusinessLogic.Countries.RO;

/// <summary>
/// A dataset or overlay builder of Romania's own publishers (<c>Countries/RO/Sources/</c>): it runs against Romania's
/// pack whatever pack is registered first (wave 20 M2). Every builder under <c>Countries/&lt;CC&gt;/</c> is country
/// specific (<c>CountryNeutralityTests</c>).
/// </summary>
public interface IRomaniaSpecific : ICountrySpecific
{
    string ICountrySpecific.CountryCode => SirutaRegister.CountryCode;
}
