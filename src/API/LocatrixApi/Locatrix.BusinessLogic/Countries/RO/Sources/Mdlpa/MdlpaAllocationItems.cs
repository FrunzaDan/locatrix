using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>
/// The records behind an allocation list's UAT values (ADR-0083): one per investment objective placed on a UAT, named by
/// the objective's title as MDLPA publishes it (a public works project of the municipality, town or commune), with the
/// programme, the lei allocated as published and the list's years; the list's own id as <see cref="CountedItem.Ref"/>.
/// The objectives indicator counts each record once; the lei indicator weighs each by its lei. County councils' objectives
/// are county-level indicators, and their records are given at the county (nothing at county level is built from UATs for
/// them); objectives on no place have none.
/// </summary>
public sealed class MdlpaAllocationItems
{
    private readonly Dictionary<(string Indicator, string Place, string Period), List<CountedItem>> _lists = [];
    private readonly List<string> _order = [];
    private readonly HashSet<string> _notWeighable = new(StringComparer.Ordinal);
    private readonly HashSet<string> _councils = new(StringComparer.Ordinal);

    /// <summary>Adds the records of one objective placed on <paramref name="uatId"/>.</summary>
    public void Add(MdlpaAllocationIndicators indicators, string uatId, string period, MdlpaListSheet sheet, MdlpaListRow row)
    {
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(sheet);
        ArgumentNullException.ThrowIfNull(row);
        var item = Item(indicators.Programme, sheet, row);
        Append(indicators.Objectives.Id, uatId, period, item);
        AppendLei(indicators.Lei.Id, uatId, period, item, row);
    }

    /// <summary>
    /// Adds the records of one objective of the county council of <paramref name="countyId"/>: placed at the county, where the
    /// council indicators are given (the title is the objective's, never a person's).
    /// </summary>
    public void AddCouncil(MdlpaAllocationIndicators indicators, string countyId, string period, MdlpaListSheet sheet, MdlpaListRow row)
    {
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(sheet);
        ArgumentNullException.ThrowIfNull(row);
        _councils.Add(indicators.ObjectivesCouncil.Id);
        _councils.Add(indicators.LeiCouncil.Id);
        var item = Item(indicators.Programme, sheet, row);
        Append(indicators.ObjectivesCouncil.Id, countyId, period, item);
        AppendLei(indicators.LeiCouncil.Id, countyId, period, item, row);
    }

    private void AppendLei(string indicator, string place, string period, CountedItem item, MdlpaListRow row)
    {
        if (Math.Round(row.Lei, 2) > 0)
        {
            // Two decimals, as the list shows its lei (the workbook's doubles carry noise such as 2605551.5599999987).
            Append(indicator, place, period, item with { Weight = Math.Round(row.Lei, 2) });
        }
        else if (row.Lei < 0)
        {
            _notWeighable.Add(indicator);
        }
    }

    /// <summary>
    /// One objective's record: its title, programme, lei as published (two decimals), the list's years, the Bucharest sector
    /// the list names (as locality) and the list's id. Public for tests.
    /// </summary>
    public static CountedItem Item(string programme, MdlpaListSheet sheet, MdlpaListRow row)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        ArgumentNullException.ThrowIfNull(row);
        var fields = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            [ItemFields.AmountLei] = Math.Round(row.Lei, 2).ToString("0.##", CultureInfo.InvariantCulture),
        };
        if (programme.Length > 0)
        {
            fields[ItemFields.Programme] = programme;
        }

        if (sheet.Years is { } years)
        {
            fields[ItemFields.Period] = years;
        }

        if (MdlpaFiles.Sector(row.Name) is not null)
        {
            fields[ItemFields.Locality] = row.Name.Trim();
        }

        var title = row.Title.Trim();
        return new CountedItem(title.Length > 0 ? title : null, fields, Ref: row.Id);
    }

    /// <summary>
    /// The record lists, each checked against the UAT values of <paramref name="observations"/>: an indicator whose records
    /// do not make up every UAT value (to the items writer's precision) (or that has an objective with negative lei) gets none,
    /// with a warning, so the dataset's other lists are still published. 
    /// </summary>
    public List<ItemEntry> Entries(IReadOnlyList<Observation> observations, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(context);
        var dropped = new HashSet<string>(_notWeighable, StringComparer.Ordinal);
        foreach (var indicator in _notWeighable)
        {
            context.Issues.Warning("items.not_given", $"{indicator}: an objective has negative lei, so its records cannot weigh it; the indicator has no record list.", indicator);
        }

        var values = new Dictionary<(string, string, string), double>();
        foreach (var o in observations)
        {
            // UAT indicators are checked at UAT level, county-council indicators at county level (their own level).
            if (_order.Contains(o.IndicatorId) && context.Geography.Matcher.ById(o.GeoId)?.Level == (_councils.Contains(o.IndicatorId) ? GeoLevels.Nuts3 : GeoLevels.Lau))
            {
                values[(o.IndicatorId, o.GeoId, o.Period)] = o.Value;
            }
        }

        foreach (var indicator in _order.Where(i => !dropped.Contains(i)))
        {
            var differ = values.Where(v => v.Key.Item1 == indicator)
                .Select(v => (v.Key, Value: v.Value, Sum: _lists.TryGetValue(v.Key, out var list) ? list.Sum(i => i.Weight ?? 1) : 0))
                .Where(v => Math.Abs(v.Value - v.Sum) > 1e-6 * Math.Max(1, Math.Abs(v.Value)))
                .ToList();
            var orphan = _lists.Keys.Count(k => k.Indicator == indicator && !values.ContainsKey(k));
            if (differ.Count > 0 || orphan > 0)
            {
                dropped.Add(indicator);
                context.Issues.Warning("items.not_given",
                    string.Create(CultureInfo.InvariantCulture, $"{indicator}: the records differ from {differ.Count} UAT values ({string.Join("; ", differ.Take(3).Select(d => $"{d.Key.Item2} {d.Value} vs {d.Sum}"))}) and {orphan} lists have no value; the indicator has no record list."),
                    indicator);
            }
        }

        return [.. _lists.Where(l => !dropped.Contains(l.Key.Indicator)).Select(l => new ItemEntry(l.Key.Indicator, l.Key.Place, l.Key.Period, l.Value))];
    }

    private void Append(string indicator, string place, string period, CountedItem item)
    {
        if (!_order.Contains(indicator))
        {
            _order.Add(indicator);
        }

        var key = (indicator, place, period);
        if (!_lists.TryGetValue(key, out var list))
        {
            _lists[key] = list = [];
        }

        list.Add(item);
    }
}
