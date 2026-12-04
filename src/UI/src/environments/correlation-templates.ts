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
];
