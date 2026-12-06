import { CorrelationTemplate } from '../app/constants/country-content.constants';

/**
 * Example questions on the correlation tab for Romania, by published dataset and indicator id. Each sets two
 * indicators, their periods and the level of places; the texts ask and point, they never state a result or a number
 * (the values come from the data). Chosen for a clear question, enough places with both values, and a pattern (or a
 * telling lack of one) in the published data; checked end to end by `e2e/correlation-templates.spec.ts`.
 */
export const ROMANIA_CORRELATION_TEMPLATES: readonly CorrelationTemplate[] = [
  {
    id: 'same-pupils-four-years-later',
    theme: 'education',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.samePupils.title:Same pupils, four years later`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.samePupils.question:Do counties whose pupils scored higher at the 8th-grade National Evaluation in 2020 also have higher baccalaureate pass rates in 2024, when the same year group sits the exam?`,
    x: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_mean_average' },
      period: '2020',
    },
    y: { ref: { datasetId: 'ro-baccalaureate', indicatorId: 'bac_pass_rate' }, period: '2024' },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.samePupils.lookFor:Whether the counties line up along a rising line, and which sit well above it (better at the baccalaureate than their 8th-grade results suggest) or well below it. Try other pairs of years four apart, or switch to municipalities.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.samePupils.caveat1:The two exams are four years apart: pupils change school and county, and baccalaureate candidates include earlier graduates who sit it again.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.samePupils.caveat2:The 2020 National Evaluation was held during the pandemic, on a reduced syllabus.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.samePupils.caveat3:By municipality, both exams are counted where the school is, and most high schools are in towns.`,
    ],
  },
  {
    id: 'richer-counties-more-cars',
    theme: 'economy',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.cars.title:Richer counties, more cars?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.cars.question:Do counties with a higher GDP per inhabitant have more passenger cars per 1,000 residents?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-registered-vehicles-ratios', indicatorId: 'passenger_cars_per_1000' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.cars.lookFor:How closely car ownership follows economic output, and the counties far from the trend in either direction.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.cars.caveat1:Cars are counted in the county where they are registered, which for company cars is not always where they are driven.`,
    ],
  },
  {
    id: 'who-buys-electric-cars',
    theme: 'economy',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.electric.title:Who buys electric cars?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.electric.question:Is the share of electric cars higher in counties with a higher GDP per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-registered-vehicles-ratios', indicatorId: 'electric_car_share' },
      period: '2025',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.electric.lookFor:Whether electric cars cluster in the richest counties or spread more evenly, and the counties with a higher share than their GDP would suggest. Move the Y period back a year at a time to see how the pattern formed.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.electric.caveat1:The share is of all registered cars, not of new sales, so it changes slowly.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.electric.caveat2:GDP is for the latest year published, one year before the car count.`,
    ],
  },
  {
    id: 'doctors-and-prosperity',
    theme: 'health',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.doctors.title:Do doctors follow prosperity?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.doctors.question:Do counties with a higher GDP per inhabitant have more doctors per 1,000 inhabitants?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-medical-staff-per-capita', indicatorId: 'doctors_per_1000' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.doctors.lookFor:Whether the counties with university medical centres stand apart from the rest, and which of the poorer counties have the fewest doctors per inhabitant.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.doctors.caveat1:Doctors are counted where they work, so a county with large regional hospitals also treats patients from its neighbours.`,
    ],
  },
  {
    id: 'fewer-family-doctors-higher-incomes',
    theme: 'health',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.familyDoctors.title:Fewer family doctors, higher incomes?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.familyDoctors.question:Where there are fewer family doctors per 10,000 residents, is the average family doctor's income higher?`,
    x: {
      ref: { datasetId: 'ro-cnas-family-doctors-per-10k', indicatorId: 'family_doctors_per_10000' },
      period: '2025-Q4',
    },
    y: {
      ref: { datasetId: 'ro-cnas-family-doctors', indicatorId: 'family_doctor_mean_income' },
      period: '2025-Q4',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.familyDoctors.lookFor:Whether incomes fall as the number of doctors per resident rises. Family doctors are paid partly by the number and age of the patients on their list, so fewer doctors can mean longer lists.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.familyDoctors.caveat1:Only doctors paid for the whole quarter are counted.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.familyDoctors.caveat2:The income is gross, as paid by the health insurance house, before the practice's costs and taxes.`,
    ],
  },
  {
    id: 'prosperity-and-unemployment',
    theme: 'economy',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.unemployment.title:Prosperity and unemployment`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.unemployment.question:Is registered unemployment lower in counties with a higher GDP per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
      period: '2024-12',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.unemployment.lookFor:The counties that combine a modest GDP with low unemployment, or the reverse, and how widely unemployment varies among the poorer counties.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.unemployment.caveat1:Registered unemployment counts only people registered with the employment agency (ANOFM); it is not the survey-based rate.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.unemployment.caveat2:December values include seasonal unemployment.`,
    ],
  },
  {
    id: 'who-pays-their-own-way',
    theme: 'public-money',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.ownRevenue.title:Which counties pay their own way?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.ownRevenue.question:Do local budgets in richer counties rely more on their own revenue and less on money from the state?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_share' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.ownRevenue.lookFor:How closely local self-reliance follows the economy, and the counties whose municipalities raise more, or less, of their budget than the county's GDP suggests.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.ownRevenue.caveat1:County values cover the county's municipalities, not the county council. Own revenue includes the shares of personal income tax that municipalities keep.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.ownRevenue.caveat2:EU-funded projects raise total revenue in the years they are paid, which lowers the share.`,
    ],
  },
  {
    id: 'small-places-spending-per-head',
    theme: 'public-money',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.spending.title:Do small communes cost more per head?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.spending.question:Is local budget spending per inhabitant higher in municipalities with fewer inhabitants?`,
    x: {
      ref: { datasetId: 'ro-population-uat', indicatorId: 'population_domicile' },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'expenditure_per_capita' },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.spending.lookFor:A few large cities stretch the X axis and squeeze thousands of communes against its left edge: sort the table by population and compare the smallest municipalities with mid-sized towns. A curved pattern like this can be real even when Pearson r is close to zero.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.spending.caveat1:Population by domicile includes people who live abroad, which lowers the values per inhabitant where many have emigrated.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.spending.caveat2:One year of spending can be dominated by a single large investment.`,
    ],
  },
  {
    id: 'are-villages-older',
    theme: 'people',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.ageing.title:Are villages older than towns?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.ageing.question:Is the share of residents aged 65 and over higher where people live less densely?`,
    x: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    y: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.ageing.lookFor:Most places sit at the left of the chart and the dense cities far to the right. Look at how widely the share of older residents varies among the sparse places: is ageing a rural trait, or concentrated in some areas? Sort the table by density.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.ageing.caveat1:Density here is the density where the average resident lives (1 km census grid), not inhabitants divided by the municipality's area.`,
    ],
  },
  {
    id: 'ageing-places-empty-homes',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.emptyHomes.title:Ageing places, empty homes`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.emptyHomes.question:Where a larger share of residents is 65 or over, are more dwellings standing empty?`,
    x: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    y: {
      ref: { datasetId: 'ro-census-housing-ratios', indicatorId: 'occupied_dwellings_share' },
      period: '2021',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.emptyHomes.lookFor:Whether the share of occupied dwellings falls as the population ages, and the exceptions: places with many empty dwellings but a young population may be holiday areas.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.emptyHomes.caveat1:Unoccupied dwellings include holiday homes, dwellings for sale or rent and abandoned ones; these figures do not tell them apart.`,
    ],
  },
  {
    id: 'older-places-more-deaths',
    theme: 'health',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.deaths.title:A strong link, for reference`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.deaths.question:Do municipalities with older populations have higher death rates?`,
    x: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    y: { ref: { datasetId: 'ro-vital-rates-uat', indicatorId: 'deaths_per_1000' }, period: '2021' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.deaths.lookFor:What a strong, expected relationship looks like, as a reference for the other examples. Places far above the line have more deaths than their age profile suggests and are worth a closer look.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.deaths.caveat1:Death rates are crude, not age-standardised, and 2021 was a year of high COVID-19 mortality.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.deaths.caveat2:Small municipalities have few deaths, so their rates jump from year to year.`,
    ],
  },
  {
    id: 'town-and-village-exam-results',
    theme: 'education',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.exams.title:Town and village exam results`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.exams.question:Do pupils in densely populated places score higher at the 8th-grade National Evaluation?`,
    x: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    y: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_mean_average' },
      period: '2021',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.exams.lookFor:Whether results rise with density, and the villages that score as well as the towns. Most places sit at the left of the chart; sort the table by density.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.exams.caveat1:Results are counted where the school is, and municipalities with fewer than 10 candidates are withheld.`,
    ],
  },
  {
    id: 'does-tourism-fill-budgets',
    theme: 'public-money',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.tourism.title:Does tourism fill local budgets?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.tourism.question:Do municipalities with more tourist nights per inhabitant raise more of their own revenue per inhabitant?`,
    x: {
      ref: { datasetId: 'ro-tourism-intensity', indicatorId: 'tourist_nights_per_1000' },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_per_capita' },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.tourism.lookFor:The resorts far to the right, and whether their own revenue stands out from places with fewer tourist nights. Resorts with few residents reach very high values per inhabitant.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.tourism.caveat1:Only municipalities with tourist accommodation of at least 5 bed places have tourist nights.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.tourism.caveat2:Own revenue includes the shares of personal income tax that municipalities keep.`,
    ],
  },
  {
    id: 'new-homes-in-flood-zones',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.flood.title:Are new homes going up in flood zones?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.flood.question:Do municipalities with a larger part of their area in the 10-year flood zone complete more or fewer new dwellings per inhabitant?`,
    x: {
      ref: { datasetId: 'ro-flood-zone-share', indicatorId: 'flood_zone_share' },
      period: '2017',
    },
    y: {
      ref: { datasetId: 'ro-dwellings-per-capita', indicatorId: 'dwellings_completed_per_1000' },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.flood.lookFor:The municipalities in the upper right: much of their area floods in a 10-year event and they still build a lot. A weak overall relationship does not rule out such places.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.flood.caveat1:The share is of the whole municipality's area, not of where the new homes stand.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.flood.caveat2:The flood zones are IGSU's 2017 map. Many municipalities have no flood zone or completed no dwellings, so many points sit on the axes.`,
    ],
  },
  {
    id: 'vat-where-own-revenue-is-low',
    theme: 'public-money',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.vat.title:Does the state top up where own revenue is low?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.vat.question:Do counties whose local budgets raise less own revenue per inhabitant receive more VAT amounts per inhabitant from the state budget?`,
    x: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_per_capita' },
      period: '2024',
    },
    y: {
      ref: {
        datasetId: 'ro-local-budget-transfers-per-capita',
        indicatorId: 'vat_amounts_per_capita',
      },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.vat.lookFor:Whether the counties fall along a descending line, and how far Spearman's ρ is from r. Then switch to municipalities: does the same pattern hold for single towns and communes?`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.vat.caveat1:VAT amounts are sums the state budget assigns to local budgets for several purposes, among them balancing local budgets; they are not all meant to make up for low own revenue.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.vat.caveat2:A county's values add up all its municipalities, so a large city can hide its rural communes.`,
    ],
  },
  {
    id: 'health-spending-and-beds',
    theme: 'health',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.healthBeds.title:Health spending and hospital beds`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.healthBeds.question:Do counties whose local budgets spend more on health per inhabitant also have more hospital beds per 1,000 inhabitants?`,
    x: {
      ref: {
        datasetId: 'ro-local-budget-health-per-capita',
        indicatorId: 'health_spend_per_capita',
      },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-hospital-beds-per-capita', indicatorId: 'hospital_beds_per_1000' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.healthBeds.lookFor:Whether the counties with large hospitals stand out on both axes. Then switch to municipalities and compare the two measures of the link: most places have no hospital at all.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.healthBeds.caveat1:Local budgets pay only part of what hospitals cost; money from other public budgets is not in these figures.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.healthBeds.caveat2:Hospitals serve patients from neighbouring places, so beds per inhabitant are high where the hospital is and zero around it.`,
    ],
  },
  {
    id: 'spending-per-pupil-and-results',
    theme: 'education',
    title: $localize`:Title of a correlation example@@data.correlationTemplates.perPupil.title:Does more spending per pupil go with better results?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates.perPupil.question:Do counties whose local budgets spend more on education per pupil have a larger share of National Evaluation candidates with an average of at least 5?`,
    x: {
      ref: {
        datasetId: 'ro-local-budget-education-per-pupil',
        indicatorId: 'education_spend_per_pupil',
      },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_share_average_5' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates.perPupil.lookFor:Whether there is a pattern at all. A weak or missing link is a finding too; try municipalities, and a log scale on X, where spending per pupil varies a lot.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.perPupil.caveat1:This is local-budget spending only; other public money for schools is not in these budgets.`,
      $localize`:Caveat of a correlation example@@data.correlationTemplates.perPupil.caveat2:Spending and the exam are from the same year, while results build up over many school years.`,
    ],
  },

  // Three indicators (Correlation (3D) tab, ADR-0028): Z is the factor that might explain, or hide, the X–Y link.
  {
    id: 'results-or-wealth',
    theme: 'education',
    title: $localize`:Title of a correlation example@@data.correlationTemplates3d.results.title:Earlier results or county wealth?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates3d.results.question:Do baccalaureate pass rates follow the same pupils' 8th-grade results, the county's GDP, or both?`,
    x: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_mean_average' },
      period: '2020',
    },
    y: { ref: { datasetId: 'ro-baccalaureate', indicatorId: 'bac_pass_rate' }, period: '2024' },
    z: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates3d.results.lookFor:Compare the partial correlation with r: if it stays close, the 8th-grade results matter whatever the county's wealth. Turn the chart to see pass rates against GDP from the side.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates3d.results.caveat1:The two exams are four years apart, and pupils move between schools and counties.`,
    ],
  },
  {
    id: 'electric-wealth-or-cars',
    theme: 'economy',
    title: $localize`:Title of a correlation example@@data.correlationTemplates3d.electric.title:Electric cars: wealth or car ownership?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates3d.electric.question:Is the electric-car share higher in richer counties because they are richer, or because they have more cars?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-registered-vehicles-ratios', indicatorId: 'electric_car_share' },
      period: '2025',
    },
    z: {
      ref: { datasetId: 'ro-registered-vehicles-ratios', indicatorId: 'passenger_cars_per_1000' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates3d.electric.lookFor:Whether the link between GDP and the electric share shrinks once car ownership is held fixed, and the counties with a high electric share whatever their number of cars.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates3d.electric.caveat1:Cars are counted in the county where they are registered, which for company cars is not always where they are driven.`,
    ],
  },
  {
    id: 'doctors-wealth-or-cities',
    theme: 'health',
    title: $localize`:Title of a correlation example@@data.correlationTemplates3d.doctors.title:Doctors: wealth or cities?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates3d.doctors.question:Do richer counties have more doctors because they are richer, or because more of their people live in dense cities with large hospitals?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-medical-staff-per-capita', indicatorId: 'doctors_per_1000' },
      period: '2024',
    },
    z: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates3d.doctors.lookFor:How much of the link between GDP and doctors is left with density held fixed, and the counties with university hospitals that stand out from the rest.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates3d.doctors.caveat1:Doctors are counted where they work, so a county with large regional hospitals also treats patients from its neighbours.`,
    ],
  },
  {
    id: 'unemployment-economy-and-age',
    theme: 'economy',
    title: $localize`:Title of a correlation example@@data.correlationTemplates3d.unemployment.title:Unemployment: economy and age`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates3d.unemployment.question:Does the age of a county's population add to what its GDP says about registered unemployment?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
      period: '2024-12',
    },
    z: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates3d.unemployment.lookFor:Compare R² from GDP alone with R² from GDP and the share of residents aged 65 and over: the difference is what age adds.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates.unemployment.caveat1:Registered unemployment counts only people registered with the employment agency (ANOFM); it is not the survey-based rate.`,
    ],
  },
  {
    id: 'exam-gap-and-money',
    theme: 'education',
    title: $localize`:Title of a correlation example@@data.correlationTemplates3d.exams.title:Is the town–village exam gap about money?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates3d.exams.question:Do pupils in denser places score higher at the National Evaluation even among municipalities with similar own revenue per inhabitant?`,
    x: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    y: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_mean_average' },
      period: '2021',
    },
    z: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_per_capita' },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates3d.exams.lookFor:If the partial correlation stays close to r, the local budget does not explain the gap between towns and villages.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates3d.exams.caveat1:Own revenue is for the latest year published; results are counted where the school is, and municipalities with fewer than 10 candidates are withheld.`,
    ],
  },
  {
    id: 'empty-homes-age-or-holidays',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@data.correlationTemplates3d.emptyHomes.title:Empty homes: ageing or holiday homes?`,
    question: $localize`:Question of a correlation example@@data.correlationTemplates3d.emptyHomes.question:Are more dwellings empty in ageing places because the population is old, or because they are holiday areas?`,
    x: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    y: {
      ref: { datasetId: 'ro-census-housing-ratios', indicatorId: 'occupied_dwellings_share' },
      period: '2021',
    },
    z: {
      ref: { datasetId: 'ro-tourism-intensity', indicatorId: 'tourist_nights_per_1000' },
      period: '2021',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@data.correlationTemplates3d.emptyHomes.lookFor:Whether the link between ageing and occupied dwellings changes once tourist nights are held fixed.`,
    caveats: [
      $localize`:Caveat of a correlation example@@data.correlationTemplates3d.emptyHomes.caveat1:Only municipalities with tourist accommodation of at least 5 bed places have tourist nights, so this compares fewer places than the two-indicator example.`,
    ],
  },
  {
    id: 'school-units-follow-pupils',
    theme: 'education',
    title: $localize`:Title of a correlation example@@templates.schoolUnits.title:Do school units follow the pupils?`,
    question: $localize`:Question of a correlation example@@templates.schoolUnits.question:Do places that lost more pupils between 2015 and 2025 keep more education units per 1,000 inhabitants in the 2025-2026 school year?`,
    x: {
      ref: { datasetId: 'ro-education-per-capita', indicatorId: 'education_units_per_1000' },
      period: '2025-2026',
    },
    y: {
      ref: { datasetId: 'ro-school-population', indicatorId: 'pupils_preuniversity' },
      period: '2025',
    },
    yFrom: '2015',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.schoolUnits.lookFor:Where the places sit around the trend, and the places with many units per 1,000 inhabitants and a large fall in pupils. Y is a % change computed by Locatrix from 2015 to 2025; places with no pupils in 2015 are left out and counted.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.schoolUnits.caveat1:X is for the 2025-2026 school year and Y covers 2015 to 2025: units are counted at the end of the period, so they say nothing about the units that closed in between.`,
      $localize`:Caveat of a correlation example@@templates.schoolUnits.caveat2:Education units include kindergartens and structures attached to another school: a place with one large school and a place with several small ones can have the same number of pupils.`,
      $localize`:Caveat of a correlation example@@templates.schoolUnits.caveat3:In a small village a few pupils change the % change a lot; size the dots by population or switch to counties.`,
    ],
  },
  {
    id: 'older-counties-more-beds-3d',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.olderBeds.title:Older counties, more hospital beds?`,
    question: $localize`:Question of a correlation example@@templates.olderBeds.question:Do counties with a larger share of people aged 65 and over have more hospital beds per 1,000 inhabitants, whatever their GDP per inhabitant?`,
    x: {
      ref: { datasetId: 'ro-population-age-structure', indicatorId: 'share_65_plus' },
      period: '2025',
    },
    y: {
      ref: { datasetId: 'ro-hospital-beds-per-capita', indicatorId: 'hospital_beds_per_1000' },
      period: '2025',
    },
    z: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.olderBeds.lookFor:Whether the link between age and beds changes once GDP per inhabitant is held fixed (the partial correlation), and which counties are far from the trend.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.olderBeds.caveat1:The age share and the beds are for 2025, GDP per inhabitant for 2024.`,
      $localize`:Caveat of a correlation example@@templates.olderBeds.caveat2:Beds are counted where the hospital is, so a county with large regional hospitals also serves its neighbours; a few counties, such as the capital, can pull a scatter of counties (the reading names the one that moves r most).`,
    ],
  },
  {
    id: 'older-villages-farther-from-hospital',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.farHospital.title:Are older places farther from a hospital?`,
    question: $localize`:Question of a correlation example@@templates.farHospital.question:Do municipalities with a larger share of people aged 65 and over have more of their residents more than 20 km in a straight line from a hospital?`,
    x: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    y: {
      ref: { datasetId: 'ro-osm-health-distance', indicatorId: 'hospital_beyond_20km_share' },
      period: '2026',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.farHospital.lookFor:How many places have no residents that far from a hospital and sit along the bottom, and the places far from the trend. Switch to counties to see whether the pattern holds at a coarser level.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.farHospital.caveat1:X is from the 2021 census and Y from hospitals mapped in OpenStreetMap in 2026 and the 2021 census grid.`,
      $localize`:Caveat of a correlation example@@templates.farHospital.caveat2:A pattern across municipalities says nothing about the older people themselves, only about the places they live in.`,
      $localize`:Caveat of a correlation example@@templates.farHospital.caveat3:Distance is in a straight line to the nearest hospital volunteers have mapped, not travel time; mapping effort differs between places.`,
    ],
  },
  {
    id: 'weak-revenue-then-departures',
    theme: 'people',
    title: $localize`:Title of a correlation example@@templates.revenueDepartures.title:Weak own revenue, people leaving later?`,
    question: $localize`:Question of a correlation example@@templates.revenueDepartures.question:Do municipalities with a lower own revenue per inhabitant in 2014 have more people leaving per 1,000 residents a year later, in 2015?`,
    x: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_per_capita' },
      period: '2014',
    },
    y: {
      ref: {
        datasetId: 'ro-domicile-migration-rates',
        indicatorId: 'domicile_departures_per_1000',
      },
      period: '2015',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.revenueDepartures.lookFor:Whether the places line up, then use the lag control to move Y further after 2014 (up to ten years) and see whether the pattern grows, fades or changes sign.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.revenueDepartures.caveat1:Local budgets are published for 2014 and 2024 but not for the years between, so X stays at 2014 and only Y can move.`,
      $localize`:Caveat of a correlation example@@templates.revenueDepartures.caveat2:Departures are changes of domicile that were registered, not all moves; many people keep their old address.`,
      $localize`:Caveat of a correlation example@@templates.revenueDepartures.caveat3:In a small municipality a handful of departures swings the rate; size the dots by population.`,
    ],
  },
  {
    id: 'eu-projects-then-sewers',
    theme: 'public-money',
    title: $localize`:Title of a correlation example@@templates.euSewers.title:EU projects first, sewers later?`,
    question: $localize`:Question of a correlation example@@templates.euSewers.question:Did municipalities that spent more of their budget on EU-funded projects in 2014 extend their sewer network more per 1,000 inhabitants between 2014 and 2024?`,
    x: {
      ref: {
        datasetId: 'ro-local-budget-spending-shares',
        indicatorId: 'eu_projects_expenditure_share',
      },
      period: '2014',
    },
    y: {
      ref: { datasetId: 'ro-water-sewer-network-ratios', indicatorId: 'sewer_network_km_per_1000' },
      period: '2024',
    },
    yFrom: '2014',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.euSewers.lookFor:Whether the places line up, and the places that extended the network a lot with little EU spending in 2014. Y is a % change computed by Locatrix from 2014 to 2024; places with no sewer network in 2014 are left out and counted.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.euSewers.caveat1:Budgets are published for 2009 to 2014 and for 2024 only: the EU spending of 2015 to 2023 is not in the data, so one year of spending is compared with ten years of change.`,
      $localize`:Caveat of a correlation example@@templates.euSewers.caveat2:Only municipalities with a sewer network are shown; a missing value is not zero. Per 1,000 inhabitants, the ratio also rises when the population falls without any new pipe.`,
    ],
  },
  {
    id: 'new-homes-where-the-jobs-are',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@templates.homesJobs.title:New homes where the jobs are?`,
    question: $localize`:Question of a correlation example@@templates.homesJobs.question:Are more new dwellings completed per 1,000 inhabitants in municipalities with more employees per 1,000 inhabitants in 2024?`,
    x: {
      ref: { datasetId: 'ro-employees-per-capita', indicatorId: 'employees_per_1000' },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-dwellings-per-capita', indicatorId: 'dwellings_completed_per_1000' },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.homesJobs.lookFor:Whether the places that completed many homes are job centres or the places around them, and the places far from the trend. The 3D version adds how closely people live together.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.homesJobs.caveat1:Both axes are divided by the population of the same place, so part of any link can come from the shared denominator.`,
      $localize`:Caveat of a correlation example@@templates.homesJobs.caveat2:Employees are counted where their employer is registered, not where they live; commuters make job centres look richer in jobs.`,
      $localize`:Caveat of a correlation example@@templates.homesJobs.caveat3:Both values are for 2024; a year with few completions in a small place gives a noisy rate.`,
    ],
  },
  {
    id: 'new-homes-jobs-density-3d',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@templates.homesJobs3d.title:New homes, jobs and density`,
    question: $localize`:Question of a correlation example@@templates.homesJobs3d.question:Do municipalities with more employees per 1,000 inhabitants complete more new dwellings, once how closely people live together is held fixed?`,
    x: {
      ref: { datasetId: 'ro-employees-per-capita', indicatorId: 'employees_per_1000' },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-dwellings-per-capita', indicatorId: 'dwellings_completed_per_1000' },
      period: '2024',
    },
    z: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.homesJobs3d.lookFor:Whether the partial correlation differs from r: it compares places with a similar population-weighted density.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.homesJobs3d.caveat1:X and Y are for 2024, Z (density from the census grid) for 2021.`,
      $localize`:Caveat of a correlation example@@templates.homesJobs3d.caveat2:X and Y are divided by the same population, so part of their link can come from the shared denominator; employees are counted where their employer is registered.`,
    ],
  },
  {
    id: 'protected-landscapes-and-tourists',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@templates.parksTourists.title:Do protected landscapes draw tourists?`,
    question: $localize`:Question of a correlation example@@templates.parksTourists.question:Do municipalities with more of their area in protected natural areas have more overnight stays per 1,000 inhabitants in 2025?`,
    x: {
      ref: { datasetId: 'ro-protected-area-share', indicatorId: 'protected_area_share' },
      period: '2025',
    },
    y: {
      ref: { datasetId: 'ro-tourism-intensity', indicatorId: 'tourist_nights_per_1000' },
      period: '2025',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.parksTourists.lookFor:Whether the places with much protected land stand out, and the places with many overnight stays and no protected land. Try the log scale for Y.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.parksTourists.caveat1:Both values are for 2025. Only municipalities with tourist accommodation of at least 5 bed places have overnight stays: the chart shows that subset, and a missing value is not zero.`,
      $localize`:Caveat of a correlation example@@templates.parksTourists.caveat2:Overnight stays per 1,000 inhabitants of a small village with one guesthouse can be very high. Protected areas often lie in mountains, which draw tourists for other reasons too.`,
    ],
  },
  {
    id: 'flood-zones-and-population-change',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@templates.floodLoss.title:Flood zones and population change`,
    question: $localize`:Question of a correlation example@@templates.floodLoss.question:Did municipalities with more of their area in the 10-year flood zone lose more of their registered population between 2017 and 2025?`,
    x: {
      ref: { datasetId: 'ro-flood-zone-share', indicatorId: 'flood_zone_share' },
      period: '2017',
    },
    y: {
      ref: { datasetId: 'ro-population-uat', indicatorId: 'population_domicile' },
      period: '2025',
    },
    yFrom: '2017',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.floodLoss.lookFor:Whether the places with a large flood zone differ from the rest, and the places far from the trend. Y is a % change computed by Locatrix from 2017 to 2025.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.floodLoss.caveat1:X is the flood map of 2017 and Y the change from 2017 to 2025. The share of the area says nothing about how many people live in the flood zone.`,
      $localize`:Caveat of a correlation example@@templates.floodLoss.caveat2:Population is by domicile, so it follows registrations rather than people who live in the place.`,
      $localize`:Caveat of a correlation example@@templates.floodLoss.caveat3:Places that lost people may have lost them for many reasons; the chart shows no cause.`,
    ],
  },
  {
    id: 'family-doctors-and-infant-deaths',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.familyInfant.title:Family doctors and infant deaths`,
    question: $localize`:Question of a correlation example@@templates.familyInfant.question:Are deaths under 1 year per 1,000 live births lower in counties with more family doctors per 1,000 inhabitants in 2024?`,
    x: {
      ref: { datasetId: 'ro-medical-staff-per-capita', indicatorId: 'family_doctors_per_1000' },
      period: '2024',
    },
    y: {
      ref: {
        datasetId: 'ro-infant-mortality-uat',
        indicatorId: 'infant_deaths_per_1000_live_births',
      },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.familyInfant.lookFor:Whether the counties line up at all, and the counties far from the trend. Counties are shown because municipalities have too few births for a rate.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.familyInfant.caveat1:Both values are for 2024. A county with few births in a year can swing the rate by chance.`,
      $localize`:Caveat of a correlation example@@templates.familyInfant.caveat2:Family doctors are counted where they work; many causes other than care affect infant deaths, and a pattern across counties says nothing about single families.`,
    ],
  },
  {
    id: 'incomers-and-jobs',
    theme: 'people',
    title: $localize`:Title of a correlation example@@templates.incomersJobs.title:Do places that attract incomers have jobs?`,
    question: $localize`:Question of a correlation example@@templates.incomersJobs.question:Do municipalities where more residents were born in another county have more employees per 1,000 inhabitants in 2021?`,
    x: {
      ref: {
        datasetId: 'ro-census-2021-birthplace-shares',
        indicatorId: 'born_in_other_county_share',
      },
      period: '2021',
    },
    y: {
      ref: { datasetId: 'ro-employees-per-capita', indicatorId: 'employees_per_1000' },
      period: '2021',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.incomersJobs.lookFor:Whether the job centres are also the places with many incomers, and the places with many incomers but few local jobs, which may be homes for people who work elsewhere.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.incomersJobs.caveat1:X is from the 2021 census (residents) and Y from employee counts for 2021 (by employer seat, per inhabitant by domicile): the two do not count the same people.`,
      $localize`:Caveat of a correlation example@@templates.incomersJobs.caveat2:Employees are counted where their employer is registered, so a company seat can make a municipality look rich in jobs.`,
    ],
  },
  {
    id: 'health-budget-and-outpatient-doctors',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.healthOutpatient.title:Local health budgets and outpatient doctors`,
    question: $localize`:Question of a correlation example@@templates.healthOutpatient.question:Do counties whose municipalities spend more on health per inhabitant in 2024 have more outpatient specialist doctors per 10,000 residents in the last quarter of 2024?`,
    x: {
      ref: {
        datasetId: 'ro-local-budget-health-per-capita',
        indicatorId: 'health_spend_per_capita',
      },
      period: '2024',
    },
    y: {
      ref: {
        datasetId: 'ro-cnas-outpatient-doctors-per-10k',
        indicatorId: 'outpatient_doctors_per_10000',
      },
      period: '2024-Q4',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.healthOutpatient.lookFor:Whether the counties line up, and the counties with many outpatient doctors and low local health spending, or the reverse.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.healthOutpatient.caveat1:X is a full year (2024) and Y the fourth quarter of 2024.`,
      $localize`:Caveat of a correlation example@@templates.healthOutpatient.caveat2:Local-budget health spending leaves out the health insurance fund, which pays the outpatient doctors: the two come from different money.`,
      $localize`:Caveat of a correlation example@@templates.healthOutpatient.caveat3:Both axes are per head of the same population, so part of any link can come from the shared denominator; county values cover the municipalities, not the county council.`,
    ],
  },
  {
    id: 'schools-ministry-vs-osm',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idSchools.title:Schools: ministry list and OpenStreetMap`,
    question: $localize`:Question of a correlation example@@templates.idSchools.question:Do the ministry's count of education units and the number of schools mapped in OpenStreetMap agree, municipality by municipality?`,
    x: {
      ref: { datasetId: 'ro-school-network', indicatorId: 'education_units' },
      period: '2025-2026',
    },
    y: { ref: { datasetId: 'ro-osm-schools', indicatorId: 'schools' }, period: '2026' },
    line: 'identity',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.idSchools.lookFor:Places on the dashed line have the same count in both. Below it, the ministry lists more than OpenStreetMap shows; above it, OpenStreetMap shows more.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idSchools.caveat1:The two are not the same thing: the ministry counts education units (schools, kindergartens, high schools and attached structures, public and private), OpenStreetMap counts points tagged as schools.`,
      $localize`:Caveat of a correlation example@@templates.idSchools.caveat2:X is the 2025-2026 school year and Y the OpenStreetMap extract of 2026; mapping effort differs between places, so a gap is not always a mistake in either source.`,
    ],
  },
  {
    id: 'hospitals-ins-vs-osm',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idHospitals.title:Hospitals: INS and OpenStreetMap`,
    question: $localize`:Question of a correlation example@@templates.idHospitals.question:Do the number of hospitals counted by INS and the number mapped in OpenStreetMap agree, municipality by municipality?`,
    x: { ref: { datasetId: 'ro-health-units-uat', indicatorId: 'hospitals' }, period: '2025' },
    y: { ref: { datasetId: 'ro-osm-health-facilities', indicatorId: 'hospitals' }, period: '2026' },
    line: 'identity',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.idHospitals.lookFor:Places on the dashed line have the same count in both. Above it, OpenStreetMap shows more hospitals than INS counts; below it, fewer.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idHospitals.caveat1:INS counts health units with beds and legal personality (health centres with beds included from 2022); OpenStreetMap counts elements volunteers tagged as hospitals, which can be buildings or sites rather than legal units.`,
      $localize`:Caveat of a correlation example@@templates.idHospitals.caveat2:X is for 2025 and Y for 2026; with few hospitals per municipality, one more or less moves a place off the line.`,
    ],
  },
  {
    id: 'pharmacies-ins-vs-osm',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idPharmacies.title:Pharmacies: INS and OpenStreetMap`,
    question: $localize`:Question of a correlation example@@templates.idPharmacies.question:Do the number of pharmacies counted by INS and the number mapped in OpenStreetMap agree, municipality by municipality?`,
    x: { ref: { datasetId: 'ro-health-units-uat', indicatorId: 'pharmacies' }, period: '2025' },
    y: { ref: { datasetId: 'ro-osm-pharmacies', indicatorId: 'pharmacies' }, period: '2026' },
    line: 'identity',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.idPharmacies.lookFor:Places on the dashed line have the same count in both. Below it, INS counts more pharmacies than OpenStreetMap shows; above it, OpenStreetMap shows more.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idPharmacies.caveat1:INS counts companies that sell medicines at retail (their points are counted separately); OpenStreetMap counts points tagged as pharmacies, so the two are not the same unit.`,
      $localize`:Caveat of a correlation example@@templates.idPharmacies.caveat2:X is for 2025 and Y for 2026. OpenStreetMap shows what volunteers have mapped, and mapping effort differs between places.`,
    ],
  },
  {
    id: 'beds-ins-vs-ministry',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idBeds.title:Hospital beds: INS and the Ministry of Health`,
    question: $localize`:Question of a correlation example@@templates.idBeds.question:Do the number of hospital beds counted by INS and the number in the Ministry of Health table agree, county by county?`,
    x: { ref: { datasetId: 'ro-hospital-beds-uat', indicatorId: 'hospital_beds' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-ms-hospital-beds-county', indicatorId: 'hospital_beds' },
      period: '2024',
    },
    line: 'identity',
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.idBeds.lookFor:Counties on the dashed line have the same number of beds in both. Below it, INS counts more beds than the Ministry table; above it, fewer.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idBeds.caveat1:The two cover different sets of hospitals: INS counts beds with an operating decision in hospitals and health centres with beds, public and private; the Ministry table counts beds in the hospitals it lists. A gap shows a difference of scope, not an error in either.`,
      $localize`:Caveat of a correlation example@@templates.idBeds.caveat2:Both are for 2024, shown by county.`,
    ],
  },
  // Analytics wave (2026-12-05): more examples, also uncomfortable ones from published data (ADR-0048: sensitive
  // indicators have no direction and no rank, never justice with civic data; the page adds `traitNotes`). Each was
  // checked against the published observations before it went in (places with both values, r and ρ); the texts
  // still only ask and point.

  // Safety and justice (counties only: the justice counts are published by county).
  {
    id: 'thefts-and-dense-places',
    theme: 'safety-justice',
    title: $localize`:Title of a correlation example@@templates.theftDensity.title:Thefts and dense places`,
    question: $localize`:Question of a correlation example@@templates.theftDensity.question:Do counties where residents live more densely have more thefts recorded by the police per 100,000 inhabitants?`,
    x: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    y: {
      ref: { datasetId: 'ro-offences-by-type-nuts3', indicatorId: 'offences_theft_rate' },
      period: '2021',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.theftDensity.lookFor:Whether one or two very dense counties pull the scatter: compare r with Spearman's ρ, which uses only the order of the counties. Then look at the counties with a similar density and very different theft rates.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.theftDensity.caveat1:These are thefts the police recorded and solved or passed to the prosecutors, not all thefts: what is reported and recorded differs between places.`,
      $localize`:Caveat of a correlation example@@templates.theftDensity.caveat2:Thefts are counted where they were recorded, and dense counties draw commuters, shoppers and tourists who are not their inhabitants.`,
      $localize`:Caveat of a correlation example@@templates.theftDensity.caveat3:A pattern across counties says nothing about the people who live in them (places, not people), and a link is not a cause.`,
    ],
  },
  {
    id: 'convictions-and-unemployment',
    theme: 'safety-justice',
    title: $localize`:Title of a correlation example@@templates.convictionsUnemployment.title:Convictions and unemployment`,
    question: $localize`:Question of a correlation example@@templates.convictionsUnemployment.question:Do counties with higher registered unemployment have more people given a final conviction per 100,000 inhabitants?`,
    x: {
      ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
      period: '2024-12',
    },
    y: {
      ref: { datasetId: 'ro-persons-convicted-county', indicatorId: 'persons_convicted_rate' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.convictionsUnemployment.lookFor:Whether there is a pattern at all; a missing link is a finding too. Then look at the counties far from the rest on either axis, and try other years of Y.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.convictionsUnemployment.caveat1:People are counted by the county of the court that convicted them, not where they live or where the offence happened.`,
      $localize`:Caveat of a correlation example@@templates.convictionsUnemployment.caveat2:A final conviction comes years after the offence, and the number of convictions also reflects how prosecutors and courts work, not only how many offences there were.`,
      $localize`:Caveat of a correlation example@@templates.convictionsUnemployment.caveat3:Registered unemployment counts only people registered with the employment agency (ANOFM). A pattern across counties says nothing about the people convicted (places, not people), and a link is not a cause.`,
    ],
  },
  {
    id: 'from-police-to-court',
    theme: 'safety-justice',
    title: $localize`:Title of a correlation example@@templates.policeCourt.title:From the police to the courts`,
    question: $localize`:Question of a correlation example@@templates.policeCourt.question:Do counties where the police solve more offences per 100,000 inhabitants also have more people given a final conviction per 100,000 inhabitants in the same year?`,
    x: {
      ref: {
        datasetId: 'ro-offences-solved-police-county',
        indicatorId: 'offences_solved_police_rate',
      },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-persons-convicted-county', indicatorId: 'persons_convicted_rate' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.policeCourt.lookFor:How closely the two steps follow each other, and the counties where one is high and the other low. Try earlier years of X: an offence solved in one year reaches a final conviction years later, if at all.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.policeCourt.caveat1:An offence solved by the police is not a conviction: many cases are dropped or end without a trial. Offences are counted by the police where they were recorded, convictions by the county of the court.`,
      $localize`:Caveat of a correlation example@@templates.policeCourt.caveat2:Both count the work of the police and the courts, not how much crime there is.`,
    ],
  },
  {
    id: 'domestic-violence-and-unemployment',
    theme: 'safety-justice',
    title: $localize`:Title of a correlation example@@templates.domesticViolence.title:Domestic violence and unemployment`,
    question: $localize`:Question of a correlation example@@templates.domesticViolence.question:Do counties where a larger share of the active population was unemployed at the 2021 census have more victims of domestic violence reported to the police per 100,000 inhabitants in 2021?`,
    x: {
      ref: {
        datasetId: 'ro-census-2021-activity-rates',
        indicatorId: 'unemployed_share_of_active',
      },
      period: '2021',
    },
    y: {
      ref: {
        datasetId: 'ro-domestic-violence-victims-county',
        indicatorId: 'domestic_violence_victims_rate',
      },
      period: '2021',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.domesticViolence.lookFor:Whether the counties line up, and the counties far from the trend in either direction. Compare r with Spearman's ρ, and try later years of Y.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.domesticViolence.caveat1:Only victims reported to the police are counted. How often victims report differs between places, so a higher rate can mean more reporting as well as more violence.`,
      $localize`:Caveat of a correlation example@@templates.domesticViolence.caveat2:Unemployment here is what residents declared at the census, not registration with the employment agency.`,
      $localize`:Caveat of a correlation example@@templates.domesticViolence.caveat3:A pattern across counties says nothing about any family or person (places, not people), and a link is not a cause.`,
    ],
  },

  // People.
  {
    id: 'emigration-and-prosperity',
    theme: 'people',
    title: $localize`:Title of a correlation example@@templates.emigrationGdp.title:Do poorer counties lose more people abroad?`,
    question: $localize`:Question of a correlation example@@templates.emigrationGdp.question:Do counties with a lower GDP per inhabitant have more permanent emigrants per 1,000 inhabitants?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-domicile-migration-rates', indicatorId: 'emigrants_per_1000' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.emigrationGdp.lookFor:Whether the counties line up at all, and the counties with many emigrants whatever their GDP. A weak link is a finding too; switch to municipalities to see single places.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.emigrationGdp.caveat1:Permanent emigrants are people who registered that they moved their domicile abroad; most people who live or work abroad keep their Romanian domicile and are not counted.`,
      $localize`:Caveat of a correlation example@@templates.emigrationGdp.caveat2:Both values are for 2024. A pattern across counties says nothing about who leaves or why.`,
    ],
  },
  {
    id: 'jobs-and-population-change',
    theme: 'people',
    title: $localize`:Title of a correlation example@@templates.jobsPopulation.title:Did jobs keep people?`,
    question: $localize`:Question of a correlation example@@templates.jobsPopulation.question:Did municipalities with more employees per 1,000 inhabitants in 2015 lose less of their registered population between 2015 and 2025?`,
    x: {
      ref: { datasetId: 'ro-employees-per-capita', indicatorId: 'employees_per_1000' },
      period: '2015',
    },
    y: {
      ref: { datasetId: 'ro-population-uat', indicatorId: 'population_domicile' },
      period: '2025',
    },
    yFrom: '2015',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.jobsPopulation.lookFor:Whether the places with many jobs kept their population, and the places with few jobs that grew anyway, often next to a large town. Y is a % change computed by Locatrix from 2015 to 2025; size the dots by population.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.jobsPopulation.caveat1:Employees are counted where their employer is registered, so a company seat can make a place look rich in jobs while its workers live elsewhere.`,
      $localize`:Caveat of a correlation example@@templates.jobsPopulation.caveat2:Population is by domicile: people who live abroad but keep their address still count, so the change follows registrations more than people.`,
    ],
  },
  {
    id: 'poorer-counties-shrinking',
    theme: 'people',
    title: $localize`:Title of a correlation example@@templates.gdpPopulation.title:Are poorer counties shrinking faster?`,
    question: $localize`:Question of a correlation example@@templates.gdpPopulation.question:Did counties with a lower GDP per inhabitant in 2014 lose more of their resident population between 2014 and 2025?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2014' },
    y: { ref: { datasetId: 'ro-population-nuts3', indicatorId: 'population' }, period: '2025' },
    yFrom: '2014',
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.gdpPopulation.lookFor:Whether the counties line up, and the counties that grew or held steady. Y is a % change computed by Locatrix from 2014 to 2025.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.gdpPopulation.caveat1:Resident population (Eurostat) counts the people who usually live in the county, unlike the population by domicile used in other examples.`,
      $localize`:Caveat of a correlation example@@templates.gdpPopulation.caveat2:A county loses people when deaths outnumber births as well as when people leave; this chart does not separate the two.`,
    ],
  },
  {
    id: 'fertility-and-prosperity',
    theme: 'people',
    title: $localize`:Title of a correlation example@@templates.fertilityGdp.title:Fewer children in richer counties?`,
    question: $localize`:Question of a correlation example@@templates.fertilityGdp.question:Do counties with a higher GDP per inhabitant have a lower total fertility rate?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-fertility-nuts3', indicatorId: 'total_fertility_rate' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.fertilityGdp.lookFor:Whether births per woman fall as GDP rises, and the counties far from the trend in either direction. Try earlier years to see whether the pattern holds.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.fertilityGdp.caveat1:The total fertility rate is the number of children a woman would have at that year's birth rates; it moves with the timing of births, not only with their number.`,
      $localize`:Caveat of a correlation example@@templates.fertilityGdp.caveat2:Both values are for 2024. A pattern across counties says nothing about any family.`,
    ],
  },

  // Health.
  {
    id: 'far-from-hospital-deaths',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.farHospitalDeaths.title:Far from a hospital, more deaths?`,
    question: $localize`:Question of a correlation example@@templates.farHospitalDeaths.question:Do municipalities whose residents live farther from the nearest hospital have more deaths per 1,000 inhabitants?`,
    x: {
      ref: { datasetId: 'ro-osm-health-distance', indicatorId: 'hospital_distance_km' },
      period: '2026',
    },
    y: { ref: { datasetId: 'ro-vital-rates-uat', indicatorId: 'deaths_per_1000' }, period: '2024' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.farHospitalDeaths.lookFor:Whether death rates rise with the distance, and how widely they vary among places at a similar distance. Remote places are often also older: the 3D version holds the share of people aged 65 and over fixed.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.farHospitalDeaths.caveat1:Distance is in a straight line to the nearest hospital mapped in OpenStreetMap in 2026, not travel time; deaths are for 2024.`,
      $localize`:Caveat of a correlation example@@templates.farHospitalDeaths.caveat2:Death rates are crude, not age-standardised, and small municipalities have few deaths, so their rates jump from year to year.`,
      $localize`:Caveat of a correlation example@@templates.farHospitalDeaths.caveat3:Deaths are counted by the domicile of the deceased, not where they died. A pattern across places says nothing about why any person died.`,
    ],
  },
  {
    id: 'far-from-hospital-deaths-age-3d',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.farHospitalDeaths3d.title:Deaths: distance or age?`,
    question: $localize`:Question of a correlation example@@templates.farHospitalDeaths3d.question:Do municipalities farther from a hospital have more deaths per 1,000 inhabitants even among places with a similar share of people aged 65 and over?`,
    x: {
      ref: { datasetId: 'ro-osm-health-distance', indicatorId: 'hospital_distance_km' },
      period: '2026',
    },
    y: { ref: { datasetId: 'ro-vital-rates-uat', indicatorId: 'deaths_per_1000' }, period: '2024' },
    z: {
      ref: { datasetId: 'ro-population-age-structure', indicatorId: 'share_65_plus' },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.farHospitalDeaths3d.lookFor:Compare the partial correlation with r: if it stays close, distance goes with deaths whatever the age profile. Then compare R² from distance alone with R² from distance and age.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.farHospitalDeaths3d.caveat1:Distance is in a straight line to hospitals mapped in OpenStreetMap; death rates are crude and jump from year to year in small places; the age share is by domicile on 1 January 2024.`,
    ],
  },
  {
    id: 'doctors-and-death-rates',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.doctorsDeaths.title:More doctors, fewer deaths?`,
    question: $localize`:Question of a correlation example@@templates.doctorsDeaths.question:Do counties with more doctors per 1,000 inhabitants have lower death rates?`,
    x: {
      ref: { datasetId: 'ro-medical-staff-per-capita', indicatorId: 'doctors_per_1000' },
      period: '2024',
    },
    y: { ref: { datasetId: 'ro-vital-rates-uat', indicatorId: 'deaths_per_1000' }, period: '2024' },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.doctorsDeaths.lookFor:Whether the counties line up, and where the counties with university medical centres sit. Age can stand behind both axes: open the 3D tab and set the share of people aged 65 and over as Z.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.doctorsDeaths.caveat1:Death rates are crude: a county with an older population has more deaths whatever its care.`,
      $localize`:Caveat of a correlation example@@templates.doctorsDeaths.caveat2:Doctors are counted where they work, and large hospitals treat patients from neighbouring counties. A link is not a cause.`,
    ],
  },
  {
    id: 'infant-deaths-and-prosperity',
    theme: 'health',
    title: $localize`:Title of a correlation example@@templates.infantGdp.title:Infant deaths and county wealth`,
    question: $localize`:Question of a correlation example@@templates.infantGdp.question:Are deaths under 1 year per 1,000 live births lower in counties with a higher GDP per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: {
        datasetId: 'ro-infant-mortality-uat',
        indicatorId: 'infant_deaths_per_1000_live_births',
      },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.infantGdp.lookFor:Whether the counties line up, how far Spearman's ρ is from r, and the poorer counties with few infant deaths, or the reverse. Move Y back a year at a time: single years are noisy.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.infantGdp.caveat1:A county with few births can swing the rate by chance; both values are for 2024.`,
      $localize`:Caveat of a correlation example@@templates.infantGdp.caveat2:A pattern across counties says nothing about single families, and many causes other than wealth affect infant deaths.`,
    ],
  },

  // Economy and jobs.
  {
    id: 'pensions-and-prosperity',
    theme: 'economy',
    title: $localize`:Title of a correlation example@@templates.pensionsGdp.title:Richer counties, higher pensions?`,
    question: $localize`:Question of a correlation example@@templates.pensionsGdp.question:Is the average state pension higher in counties with a higher GDP per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: {
        datasetId: 'ro-average-pension-county',
        indicatorId: 'average_pension_state_insurance',
      },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.pensionsGdp.lookFor:How closely pensions follow today's economy, and the counties far from the trend: a pension reflects wages earned over decades, sometimes in industries that have since closed.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.pensionsGdp.caveat1:This is the average of state social insurance pensions; farmers' pensions are a separate series.`,
      $localize`:Caveat of a correlation example@@templates.pensionsGdp.caveat2:Both values are for 2024: the pension is a monthly amount in lei, GDP a yearly amount in euro per inhabitant.`,
    ],
  },
  {
    id: 'farming-counties-and-gdp',
    theme: 'economy',
    title: $localize`:Title of a correlation example@@templates.farmingGdp.title:Farming counties and GDP`,
    question: $localize`:Question of a correlation example@@templates.farmingGdp.question:Do counties where a larger share of the employed work in agriculture have a lower GDP per inhabitant?`,
    x: {
      ref: {
        datasetId: 'ro-agriculture-shares-nuts3',
        indicatorId: 'agriculture_employment_share',
      },
      period: '2023',
    },
    y: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2023' },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.farmingGdp.lookFor:Whether the counties fall along a descending line, and the farming counties with a GDP above the trend. Try a log scale for Y.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.farmingGdp.caveat1:Employment in agriculture includes people who work on their own small farm, whose output may be small or for their own use.`,
      $localize`:Caveat of a correlation example@@templates.farmingGdp.caveat2:Both values are for 2023, the latest year with both.`,
    ],
  },

  // Elections (civic data, never with justice data: ADR-0048).
  {
    id: 'turnout-where-many-are-away',
    theme: 'civic',
    title: $localize`:Title of a correlation example@@templates.turnoutAbsent.title:Turnout where many are away`,
    question: $localize`:Question of a correlation example@@templates.turnoutAbsent.question:Was turnout at the 2020 parliamentary election lower in municipalities where more of the people with a domicile there did not live there at the 2021 census?`,
    x: {
      ref: { datasetId: 'ro-absent-population-share', indicatorId: 'absent_population_share' },
      period: '2021',
    },
    y: { ref: { datasetId: 'ro-turnout-parliamentary', indicatorId: 'turnout' }, period: '2020' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.turnoutAbsent.lookFor:Whether turnout falls as the absent share rises, and the places far from the trend. People who live elsewhere stay on the permanent lists of the place of their domicile, so they count in the turnout's denominator.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.turnoutAbsent.caveat1:The absent share is the population by domicile minus the census residents, as a share of the population by domicile: a rough measure that also counts people living elsewhere in Romania.`,
      $localize`:Caveat of a correlation example@@templates.turnoutAbsent.caveat2:The election was in December 2020 and the census in December 2021. A pattern across places says nothing about how any person voted, or why.`,
    ],
  },
  {
    id: 'turnout-away-or-age-3d',
    theme: 'civic',
    title: $localize`:Title of a correlation example@@templates.turnoutAbsent3d.title:Turnout: people away or older residents?`,
    question: $localize`:Question of a correlation example@@templates.turnoutAbsent3d.question:Does the share of people away still go with turnout among municipalities with a similar share of residents aged 65 and over?`,
    x: {
      ref: { datasetId: 'ro-absent-population-share', indicatorId: 'absent_population_share' },
      period: '2021',
    },
    y: { ref: { datasetId: 'ro-turnout-parliamentary', indicatorId: 'turnout' }, period: '2020' },
    z: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.turnoutAbsent3d.lookFor:Compare the partial correlation with r, and R² from the absent share alone with R² from both: the difference is what age adds.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.turnoutAbsent3d.caveat1:Turnout is for the 2020 parliamentary election; the absent share and the age share are from the 2021 census. Places, not people: nothing here says who voted.`,
    ],
  },
  {
    id: 'do-older-places-vote-more',
    theme: 'civic',
    title: $localize`:Title of a correlation example@@templates.turnoutAge.title:Do older places vote more?`,
    question: $localize`:Question of a correlation example@@templates.turnoutAge.question:Was turnout at the 2024 parliamentary election higher in municipalities with a larger share of people aged 65 and over?`,
    x: {
      ref: { datasetId: 'ro-population-age-structure', indicatorId: 'share_65_plus' },
      period: '2024',
    },
    y: { ref: { datasetId: 'ro-turnout-parliamentary', indicatorId: 'turnout' }, period: '2024' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.turnoutAge.lookFor:Whether turnout rises with the share of older residents, and the young places with a high turnout or the old ones with a low turnout.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.turnoutAge.caveat1:The age share is by domicile on 1 January 2024, so it includes people who live abroad, who also stay on the lists.`,
      $localize`:Caveat of a correlation example@@templates.turnoutAge.caveat2:A pattern across places says nothing about how old the voters are: places, not people.`,
    ],
  },
  {
    id: 'small-communes-local-turnout',
    theme: 'civic',
    title: $localize`:Title of a correlation example@@templates.turnoutSize.title:Do small communes turn out for local elections?`,
    question: $localize`:Question of a correlation example@@templates.turnoutSize.question:Was turnout at the 2024 local elections higher in municipalities with fewer inhabitants?`,
    x: {
      ref: { datasetId: 'ro-population-uat', indicatorId: 'population_domicile' },
      period: '2024',
    },
    y: { ref: { datasetId: 'ro-turnout-local', indicatorId: 'turnout' }, period: '2024' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.turnoutSize.lookFor:A few cities stretch the X axis: switch X to a log scale, and compare r with Spearman's ρ, which uses only the order of the places. A pattern can be clear in the order of the places even when r is small.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.turnoutSize.caveat1:Population is by domicile on 1 January 2024; turnout is the voters who voted as a share of the voters on the place's permanent lists.`,
      $localize`:Caveat of a correlation example@@templates.turnoutSize.caveat2:A pattern across places says nothing about why people vote.`,
    ],
  },
  {
    id: 'turnout-and-own-revenue',
    theme: 'civic',
    title: $localize`:Title of a correlation example@@templates.turnoutRevenue.title:Turnout and town-hall revenue`,
    question: $localize`:Question of a correlation example@@templates.turnoutRevenue.question:Was turnout at the 2024 parliamentary election higher in municipalities that raise more own revenue per inhabitant?`,
    x: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_per_capita' },
      period: '2024',
    },
    y: { ref: { datasetId: 'ro-turnout-parliamentary', indicatorId: 'turnout' }, period: '2024' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.turnoutRevenue.lookFor:Whether turnout rises with own revenue, and the places with little revenue and a high turnout. Own revenue is a rough sign of local economic activity, not of residents' incomes; try a log scale for X.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.turnoutRevenue.caveat1:Own revenue includes the shares of personal income tax that municipalities keep, so it is higher where more people work. A link is not a cause.`,
    ],
  },

  // Public money.
  {
    id: 'transfers-and-unemployment',
    theme: 'public-money',
    title: $localize`:Title of a correlation example@@templates.transfersUnemployment.title:Does money from other budgets follow unemployment?`,
    question: $localize`:Question of a correlation example@@templates.transfersUnemployment.question:Do municipalities where a larger share of the active population was unemployed at the 2021 census receive more transfers from other budgets per inhabitant in 2024?`,
    x: {
      ref: {
        datasetId: 'ro-census-2021-activity-rates',
        indicatorId: 'unemployed_share_of_active',
      },
      period: '2021',
    },
    y: {
      ref: {
        datasetId: 'ro-local-budget-transfers-per-capita',
        indicatorId: 'transfers_per_capita',
      },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.transfersUnemployment.lookFor:Whether there is a pattern at all, and the places with high unemployment and few transfers, or the reverse. A missing link is a finding too: transfers follow many rules, among them balancing local budgets.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.transfersUnemployment.caveat1:Transfers are the amounts shared from VAT and the subsidies together, in nominal lei, per inhabitant by domicile.`,
      $localize`:Caveat of a correlation example@@templates.transfersUnemployment.caveat2:Unemployment is from the 2021 census and the transfers from 2024; local budgets for the years between are not published.`,
    ],
  },

  // Housing and environment.
  {
    id: 'empty-homes-where-people-left',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@templates.emptyHomesLoss.title:Empty homes where people left?`,
    question: $localize`:Question of a correlation example@@templates.emptyHomesLoss.question:Did municipalities with a smaller share of occupied dwellings at the 2021 census lose more of their registered population between 2011 and 2021?`,
    x: {
      ref: { datasetId: 'ro-census-housing-ratios', indicatorId: 'occupied_dwellings_share' },
      period: '2021',
    },
    y: {
      ref: { datasetId: 'ro-population-uat', indicatorId: 'population_domicile' },
      period: '2021',
    },
    yFrom: '2011',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.emptyHomesLoss.lookFor:Whether the places with many empty dwellings are the ones that lost people, and the places with many empty dwellings and a growing population, which may be holiday areas. Y is a % change computed by Locatrix from 2011 to 2021.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.emptyHomesLoss.caveat1:Unoccupied dwellings include holiday homes, dwellings for sale or rent and abandoned ones; these figures do not tell them apart.`,
      $localize`:Caveat of a correlation example@@templates.emptyHomesLoss.caveat2:Population is by domicile, so people who left the country but kept their address still count.`,
    ],
  },
  {
    id: 'hot-days-older-places',
    theme: 'housing-environment',
    title: $localize`:Title of a correlation example@@templates.hotDaysAge.title:More hot days ahead for older places?`,
    question: $localize`:Question of a correlation example@@templates.hotDaysAge.question:Are the municipalities with more projected days of 35 °C or more in 2021–2050 the ones with a larger share of residents aged 65 and over?`,
    x: {
      ref: { datasetId: 'ro-roadapt-hot-days', indicatorId: 'hot_days_rcp45' },
      period: '2021-2050',
    },
    y: { ref: { datasetId: 'ro-census-age-shares', indicatorId: 'share_65_plus' }, period: '2021' },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.hotDaysAge.lookFor:Whether the places with the most projected hot days are also the oldest, and the old places the models expect to stay cooler. Switch to counties to see the broad picture.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hotDaysAge.caveat1:Hot days are a 30-year average modelled by RO-ADAPT under the RCP4.5 scenario, not measurements; the age share is from the 2021 census.`,
      $localize`:Caveat of a correlation example@@templates.hotDaysAge.caveat2:A pattern across places says nothing about the older people themselves, only about the places they live in.`,
    ],
  },

  // Education.
  {
    id: 'exam-results-where-many-are-away',
    theme: 'education',
    title: $localize`:Title of a correlation example@@templates.examsAbsent.title:Exam results where many are away`,
    question: $localize`:Question of a correlation example@@templates.examsAbsent.question:Do pupils score differently at the 8th-grade National Evaluation in municipalities where more of the people with a domicile there were away at the 2021 census?`,
    x: {
      ref: { datasetId: 'ro-absent-population-share', indicatorId: 'absent_population_share' },
      period: '2021',
    },
    y: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_mean_average' },
      period: '2021',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.examsAbsent.lookFor:Whether results rise or fall with the absent share, and the places far from the trend. The absent share counts adults and children alike, not parents in particular.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.examsAbsent.caveat1:Results are counted where the school is, and municipalities with fewer than 10 candidates are withheld.`,
      $localize`:Caveat of a correlation example@@templates.examsAbsent.caveat2:A pattern across places says nothing about any pupil or family: places, not people.`,
    ],
  },

  // Two sources counting the same thing (the 45° line).
  {
    id: 'unemployed-registered-vs-census',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idUnemployed.title:Unemployed: employment agencies and the census`,
    question: $localize`:Question of a correlation example@@templates.idUnemployed.question:Do the number of people registered as unemployed at the end of 2021 and the number who said they were unemployed at the 2021 census agree, municipality by municipality?`,
    x: {
      ref: { datasetId: 'ro-registered-unemployed-uat', indicatorId: 'unemployed_registered' },
      period: '2021',
    },
    y: { ref: { datasetId: 'ro-census-2021-activity', indicatorId: 'unemployed' }, period: '2021' },
    line: 'identity',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.idUnemployed.lookFor:Places on the dashed line have the same count in both. Above it, the census counts more unemployed than are registered; below it, fewer.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idUnemployed.caveat1:The two are not the same measure: the census asks residents about their own situation, while only people registered with the employment agency (ANOFM) count as registered unemployed, with or without benefits.`,
      $localize`:Caveat of a correlation example@@templates.idUnemployed.caveat2:Registrations are at the end of December 2021, the census on 1 December 2021.`,
    ],
  },
  {
    id: 'population-domicile-vs-census',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idPopulation.title:Population: by domicile and the 2021 census`,
    question: $localize`:Question of a correlation example@@templates.idPopulation.question:Do the population by domicile and the residents counted by the 2021 census agree, municipality by municipality?`,
    x: {
      ref: { datasetId: 'ro-population-uat', indicatorId: 'population_domicile' },
      period: '2021',
    },
    y: {
      ref: { datasetId: 'ro-census-2021-uat', indicatorId: 'resident_population' },
      period: '2021',
    },
    line: 'identity',
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.idPopulation.lookFor:Places on the dashed line have the same count in both. Below it, more people have their domicile in the place than live there; above it, more live there than have their domicile there.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idPopulation.caveat1:The population by domicile is on 1 January 2021 and the census on 1 December 2021, 11 months later.`,
      $localize`:Caveat of a correlation example@@templates.idPopulation.caveat2:Domicile is the address in the identity card; the census counts the people who usually live in the place, so the gap includes people who live abroad or elsewhere in Romania.`,
    ],
  },
  {
    id: 'family-doctors-ins-vs-cnas',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idFamilyDoctors.title:Family doctors: INS and CNAS`,
    question: $localize`:Question of a correlation example@@templates.idFamilyDoctors.question:Do the number of family doctors counted by INS for 2025 and the number paid by the health insurance houses for the whole last quarter of 2025 agree, county by county?`,
    x: {
      ref: { datasetId: 'ro-medical-staff-uat', indicatorId: 'family_doctors' },
      period: '2025',
    },
    y: {
      ref: { datasetId: 'ro-cnas-family-doctors', indicatorId: 'family_doctors_full_quarter' },
      period: '2025-Q4',
    },
    line: 'identity',
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.idFamilyDoctors.lookFor:Counties on the dashed line have the same count in both. Below it, INS counts more family doctors than CNAS paid for the whole quarter; above it, fewer.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idFamilyDoctors.caveat1:INS counts the family doctors working in the county, public and private; CNAS counts only doctors under contract who were paid for the whole quarter. A gap shows a difference of scope, not an error in either.`,
    ],
  },
  {
    id: 'births-ins-vs-eurostat',
    theme: 'two-sources',
    title: $localize`:Title of a correlation example@@templates.idBirths.title:Births: INS and Eurostat`,
    question: $localize`:Question of a correlation example@@templates.idBirths.question:Do the live births of 2024 counted by INS by the mother's domicile and those published by Eurostat agree, county by county?`,
    x: { ref: { datasetId: 'ro-vital-events-uat', indicatorId: 'live_births' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-population-change-nuts3', indicatorId: 'live_births' },
      period: '2024',
    },
    line: 'identity',
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.idBirths.lookFor:Counties on the dashed line have the same count in both. Below it, INS counts more births than Eurostat; above it, fewer.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.idBirths.caveat1:INS's table counts births by the mother's domicile; Eurostat's regional figures can follow another definition of where the mother lives. A gap shows a difference of definition, not an error in either.`,
    ],
  },

  // Three indicators: is it unemployment or the county's wealth?
  {
    id: 'convictions-unemployment-wealth-3d',
    theme: 'safety-justice',
    title: $localize`:Title of a correlation example@@templates.convictions3d.title:Convictions: unemployment or wealth?`,
    question: $localize`:Question of a correlation example@@templates.convictions3d.question:Does the county's GDP per inhabitant change what registered unemployment says about people given a final conviction per 100,000 inhabitants?`,
    x: {
      ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
      period: '2024-12',
    },
    y: {
      ref: { datasetId: 'ro-persons-convicted-county', indicatorId: 'persons_convicted_rate' },
      period: '2024',
    },
    z: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.convictions3d.lookFor:Compare the partial correlation with r: it compares counties with a similar GDP per inhabitant. Turn the chart to see convictions against GDP from the side.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.convictions3d.caveat1:People are counted by the county of the court that convicted them; unemployment is for December 2024 and GDP for 2024. Counties are places, not people: nothing here says who is convicted.`,
    ],
  },

  // Hard questions (wave 19): pointed titles about money, need and fairness. The texts ask and point; every result
  // comes from the chart, its reading and its chips (ADR-0048 amendment 2026-12-06). Each was checked on the published
  // observations (n, Pearson r and Spearman ρ) before it was added.
  {
    id: 'hard-state-money-poorer-counties',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardTransfersGdp.title:Does the state's money go where the need is?`,
    question: $localize`:Question of a correlation example@@templates.hardTransfersGdp.question:Do the municipalities of counties with a lower GDP per inhabitant receive more from the state and other budgets per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: {
        datasetId: 'ro-local-budget-transfers-per-capita',
        indicatorId: 'transfers_per_capita',
      },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardTransfersGdp.lookFor:Whether the counties fall along a descending line, and the poorer counties that receive little, or the richer ones that receive much. Compare Pearson r with Spearman's ρ: a few counties far from the rest can make or hide a pattern. GDP is only one measure of need; the 3D example that holds density fixed asks whether wealth is the reason.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardTransfersGdp.caveat1:Transfers are the amounts shared from VAT and the subsidies together, in nominal lei, per inhabitant by domicile. Much of them pays for set services, such as schools and social assistance, not for need in general.`,
      $localize`:Caveat of a correlation example@@templates.hardTransfersGdp.caveat2:County values add up the county's municipalities, not the county council. GDP is counted where it is produced, so it says little about the incomes of the people who live in the county.`,
      $localize`:Caveat of a correlation example@@templates.hardTransfersGdp.caveat3:Counties are places, not people: what a county receives per inhabitant says nothing about any one resident.`,
    ],
  },
  {
    id: 'hard-state-money-poorer-or-denser-3d',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardTransfersGdp3d.title:State money: poorer counties, or less urban ones?`,
    question: $localize`:Question of a correlation example@@templates.hardTransfersGdp3d.question:Does the county's population-weighted density change what GDP per inhabitant says about the transfers its municipalities receive per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: {
        datasetId: 'ro-local-budget-transfers-per-capita',
        indicatorId: 'transfers_per_capita',
      },
      period: '2024',
    },
    z: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardTransfersGdp3d.lookFor:Compare the partial correlation with r: it compares counties of a similar density. If the link between wealth and transfers fades once density is held fixed, the money may follow how people live more than how rich the county is. Turn the chart to see transfers against density from the side.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardTransfersGdp3d.caveat1:Density is from the 2021 census grid; GDP and transfers are for 2024. Transfers are the amounts shared from VAT and the subsidies, in nominal lei per inhabitant by domicile, over the county's municipalities.`,
      $localize`:Caveat of a correlation example@@templates.hardTransfersGdp3d.caveat2:Counties are places, not people: nothing here says what any one resident receives.`,
    ],
  },
  {
    id: 'hard-poorer-counties-invest-more',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardCapitalGdp.title:Do poorer counties build more?`,
    question: $localize`:Question of a correlation example@@templates.hardCapitalGdp.question:Do the municipalities of counties with a lower GDP per inhabitant spend a larger share of their budgets on investment?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: {
        datasetId: 'ro-local-budget-spending-shares',
        indicatorId: 'capital_expenditure_share',
      },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardCapitalGdp.lookFor:Whether the counties fall along a descending line, and the richer counties whose municipalities still invest a large share. A share says how a budget is split, not how much is built: compare it with spending per inhabitant in the same counties.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardCapitalGdp.caveat1:This is money spent in one year, from the executed budgets, not money allocated: an allocation from a national programme can wait years to be paid, and EU and PNRR projects pay out in waves.`,
      $localize`:Caveat of a correlation example@@templates.hardCapitalGdp.caveat2:County values cover the county's municipalities, not the county council. Counties are places, not people.`,
    ],
  },
  {
    id: 'hard-state-tops-up-weak-revenue',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardTopUp.title:Does the state top up the places that raise least?`,
    question: $localize`:Question of a correlation example@@templates.hardTopUp.question:Do municipalities with less own revenue per inhabitant receive more from the state and other budgets per inhabitant?`,
    x: {
      ref: { datasetId: 'ro-local-budget-per-capita', indicatorId: 'own_revenue_per_capita' },
      period: '2024',
    },
    y: {
      ref: {
        datasetId: 'ro-local-budget-transfers-per-capita',
        indicatorId: 'transfers_per_capita',
      },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardTopUp.lookFor:Whether there is a pattern at all, and how far apart the places with the same own revenue are. A few places stretch both axes: switch both to a log scale and compare r with Spearman's ρ. A missing link is a finding too.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardTopUp.caveat1:Transfers are the amounts shared from VAT and the subsidies together, in nominal lei, per inhabitant by domicile; the rules that share them weigh more than own revenue, and part of them pays for set services such as schools.`,
      $localize`:Caveat of a correlation example@@templates.hardTopUp.caveat2:Small communes share fixed costs among few inhabitants, so their values per inhabitant are high on both axes: size the dots by population. Municipalities are places, not people.`,
    ],
  },
  {
    id: 'hard-doctors-where-the-old-are',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardDoctorsAge.title:Are the doctors where the older people are?`,
    question: $localize`:Question of a correlation example@@templates.hardDoctorsAge.question:Do counties with a larger share of residents aged 65 and over have more doctors per 1,000 inhabitants?`,
    x: {
      ref: { datasetId: 'ro-population-age-structure', indicatorId: 'share_65_plus' },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-medical-staff-per-capita', indicatorId: 'doctors_per_1000' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardDoctorsAge.lookFor:Whether there is a pattern at all, and the counties with many older residents and few doctors. Doctors gather where the medical universities and large hospitals are; try family doctors per 1,000 inhabitants on Y, who work closer to their patients.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardDoctorsAge.caveat1:Doctors are counted where they work, not where their patients live; a county with large regional hospitals also treats its neighbours.`,
      $localize`:Caveat of a correlation example@@templates.hardDoctorsAge.caveat2:The share aged 65 and over is a rough measure of need. Counties are places, not people: it says nothing about the health of any one person.`,
    ],
  },
  {
    id: 'hard-far-from-hospital-infant-deaths',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardInfantDistance.title:Far from a hospital, more infant deaths?`,
    question: $localize`:Question of a correlation example@@templates.hardInfantDistance.question:Do counties where more residents live over 20 km in a straight line from a hospital have a higher infant mortality?`,
    x: {
      ref: { datasetId: 'ro-osm-health-distance', indicatorId: 'hospital_beyond_20km_share' },
      period: '2026',
    },
    y: {
      ref: {
        datasetId: 'ro-infant-mortality-uat',
        indicatorId: 'infant_deaths_per_1000_live_births',
      },
      period: '2025',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardInfantDistance.lookFor:Move the Y period back a year at a time: infant deaths are few in most counties, so the pattern can change from one year to the next. A pattern that holds over many years says more than any single year.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardInfantDistance.caveat1:Distance is in a straight line to the nearest hospital mapped in OpenStreetMap, not travel time, and says nothing about the kind of hospital or whether it has a maternity ward.`,
      $localize`:Caveat of a correlation example@@templates.hardInfantDistance.caveat2:These are recorded deaths under one year per 1,000 live births of the same year; a few deaths more or fewer move a small county's rate a lot.`,
      $localize`:Caveat of a correlation example@@templates.hardInfantDistance.caveat3:Counties are places, not people: nothing here says how far any one family lives from a hospital.`,
    ],
  },
  {
    id: 'hard-old-cars-poorer-counties',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardOldCars.title:Old cars in poorer counties?`,
    question: $localize`:Question of a correlation example@@templates.hardOldCars.question:Is the share of passenger cars over 20 years old higher in counties with a lower GDP per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2023' },
    y: {
      ref: { datasetId: 'ro-passenger-cars-age-shares', indicatorId: 'cars_over_20_share' },
      period: '2023',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardOldCars.lookFor:Compare Pearson r with Spearman's ρ: when they differ, a few counties far from the rest drive r. Look for the poorer counties with a young fleet, and move both periods back a year at a time.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardOldCars.caveat1:Cars are counted where they are registered: company and leasing cars are registered where the firm is, which lowers the share of old cars in a few counties.`,
      $localize`:Caveat of a correlation example@@templates.hardOldCars.caveat2:Counties are places, not people: an old fleet says nothing about who drives the old cars.`,
    ],
  },
  {
    id: 'hard-domestic-violence-jobs-or-departures-3d',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardViolence3d.title:Domestic violence: unemployment or departures?`,
    question: $localize`:Question of a correlation example@@templates.hardViolence3d.question:Does the share of the population away from home at the 2021 census change what unemployment says about the victims of domestic violence reported to the police per 100,000 inhabitants?`,
    x: {
      ref: {
        datasetId: 'ro-census-2021-activity-rates',
        indicatorId: 'unemployed_share_of_active',
      },
      period: '2021',
    },
    y: {
      ref: {
        datasetId: 'ro-domestic-violence-victims-county',
        indicatorId: 'domestic_violence_victims_rate',
      },
      period: '2021',
    },
    z: {
      ref: { datasetId: 'ro-absent-population-share', indicatorId: 'absent_population_share' },
      period: '2021',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardViolence3d.lookFor:Compare the partial correlation with r: it compares counties where a similar share of the population was away. Turn the chart to see the victims against the absent share from the side.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardViolence3d.caveat1:These are victims reported to the police, not all victims: reporting differs between counties and over time, and much violence is never reported.`,
      $localize`:Caveat of a correlation example@@templates.hardViolence3d.caveat2:Counties are places, not people: nothing here says who commits or suffers violence, or that an unemployed person, or a family with someone abroad, is more likely to.`,
      $localize`:Caveat of a correlation example@@templates.hardViolence3d.caveat3:Unemployment and the absent population are from the 2021 census, the victims from the police's count for 2021.`,
    ],
  },
  {
    id: 'hard-state-money-turnout-age-3d',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardTurnout3d.title:Do places that live on state money vote more?`,
    question: $localize`:Question of a correlation example@@templates.hardTurnout3d.question:Does the share of residents aged 65 and over change what transfers per inhabitant say about turnout at the 2024 local elections?`,
    x: {
      ref: {
        datasetId: 'ro-local-budget-transfers-per-capita',
        indicatorId: 'transfers_per_capita',
      },
      period: '2024',
    },
    y: { ref: { datasetId: 'ro-turnout-local', indicatorId: 'turnout' }, period: '2024' },
    z: {
      ref: { datasetId: 'ro-population-age-structure', indicatorId: 'share_65_plus' },
      period: '2024',
    },
    level: 'lau',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardTurnout3d.lookFor:Compare the partial correlation with r: it compares places with a similar share of older residents. Look at where the small communes sit: their few inhabitants share fixed costs, which raises transfers per inhabitant. Try a log scale on X.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardTurnout3d.caveat1:Turnout is of the voters on the permanent lists, who include people living abroad; transfers are the amounts shared from VAT and the subsidies, in nominal lei per inhabitant by domicile.`,
      $localize`:Caveat of a correlation example@@templates.hardTurnout3d.caveat2:Places, not people: a commune's turnout says nothing about whether the people who benefit from public money vote, or how.`,
    ],
  },
  {
    id: 'hard-exam-results-county-wealth',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardExamWealth.title:A test of the pupils, or of the county?`,
    question: $localize`:Question of a correlation example@@templates.hardExamWealth.question:Are the 8th-grade National Evaluation averages higher in counties with a higher GDP per inhabitant?`,
    x: { ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' }, period: '2024' },
    y: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_mean_average' },
      period: '2024',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardExamWealth.lookFor:Whether the counties line up along a rising line, and the poorer counties whose pupils score above the trend. Try the share of candidates with an average of at least 5 on Y, and earlier years.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardExamWealth.caveat1:The mean is of the pupils who sat the exam, counted where their school is; pupils who left school earlier, or did not sit it, are not in it.`,
      $localize`:Caveat of a correlation example@@templates.hardExamWealth.caveat2:Counties are places, not people: a county's mean says nothing about any one pupil or the income of their family.`,
    ],
  },
  {
    id: 'hard-more-pupils-per-teacher-results-3d',
    theme: 'hard-questions',
    title: $localize`:Title of a correlation example@@templates.hardPupilsTeacher3d.title:More pupils per teacher, better results?`,
    question: $localize`:Question of a correlation example@@templates.hardPupilsTeacher3d.question:Does the county's population-weighted density change what the number of pupils per teacher says about the 8th-grade National Evaluation mean?`,
    x: {
      ref: { datasetId: 'ro-pupils-per-teacher-county', indicatorId: 'pupils_per_teacher' },
      period: '2024',
    },
    y: {
      ref: { datasetId: 'ro-national-evaluation', indicatorId: 'en_mean_average' },
      period: '2025',
    },
    z: {
      ref: { datasetId: 'ro-population-grid-uat', indicatorId: 'population_weighted_density' },
      period: '2021',
    },
    level: 'nuts3',
    lookFor: $localize`:What to look for in a correlation example@@templates.hardPupilsTeacher3d.lookFor:Compare the partial correlation with r: it compares counties of a similar density. Turn the chart to see the results against density from the side: crowded classes and strong results can both belong to the towns.`,
    caveats: [
      $localize`:Caveat of a correlation example@@templates.hardPupilsTeacher3d.caveat1:Pupils per teacher counts children in kindergarten and pupils of every pre-university level, not the size of 8th-grade classes, in the 2024-2025 school year, which ended with the 2025 exam.`,
      $localize`:Caveat of a correlation example@@templates.hardPupilsTeacher3d.caveat2:Pupils are counted by INS and teachers by the Ministry of Education, so the two counts do not always cover the same schools.`,
      $localize`:Caveat of a correlation example@@templates.hardPupilsTeacher3d.caveat3:Counties are places, not people: nothing here says how any one class, teacher or pupil does.`,
    ],
  },
];
