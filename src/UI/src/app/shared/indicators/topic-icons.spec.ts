import { isIconName } from '../../core/config/icons.constants';
import { categoryIcon } from './data-icons';
import { explainIndicator, indicatorIcon, TOPIC_ICONS, topicIcon } from './topic-icons';

describe('topic icons', () => {
  it('has an icon that exists for every word, each word in the singular', () => {
    for (const [word, icon] of Object.entries(TOPIC_ICONS)) {
      expect(isIconName(icon), word).toBe(true);
      expect(topicIcon(word), word).toBe(icon);
      expect(word, word).toMatch(/^[a-z]+$/);
    }
  });

  it('reads a topic from the words of an id, singular or plural, whatever joins them', () => {
    expect(topicIcon('family_doctors_per_10000', 'health')).toBe('stethoscope');
    expect(topicIcon('libraries_public', 'heritage')).toBe('menu_book');
    expect(topicIcon('sewer-network')).toBe('plumbing');
    // Things that are also on the maps come from their table.
    expect(topicIcon('pharmacies', 'health')).toBe('local_pharmacy');
    // The word that says more wins.
    expect(topicIcon('electric_cars', 'transport')).toBe('electric_car');
    expect(topicIcon('family_doctor_mean_income', 'health')).toBe('payments');
  });

  it('shows kindergartens and schools together as schools', () => {
    expect(topicIcon('kindergartens', 'education')).toBe('child_care');
    expect(topicIcon('kindergartens-and-schools')).toBe('school');
  });

  it('says which word decided', () => {
    expect(explainIndicator('family_doctors', 'health')).toEqual({
      icon: 'stethoscope',
      reason: 'word',
      word: 'doctor',
    });
    expect(explainIndicator('deaths', 'health').reason).toBe('category');
  });

  it("takes the dataset's word when the indicator's own id names nothing", () => {
    expect(explainIndicator('in_use_km', 'transport', 'xx-road-programme')).toEqual({
      icon: 'road',
      reason: 'word',
      word: 'road',
      ofDataset: true,
    });
    // Its own word first; no guess for a dataset of two things; "green" says nothing of the area it is a share of.
    expect(indicatorIcon('railways_km', 'transport', 'xx-road-programme')).toBe('train');
    expect(indicatorIcon('gyms_total', 'education', 'xx-school-labs-gyms')).toBe('school');
    expect(explainIndicator('built_up_area_ha', 'infrastructure', 'xx-green-space').reason).toBe(
      'category',
    );
    // A word that turns the others round still does.
    expect(explainIndicator('deaths', 'economy', 'xx-firms').reason).toBe('category');
  });

  it('never reads part of a word', () => {
    expect(topicIcon('cardiology')).toBeNull();
    expect(topicIcon('embedded')).toBeNull();
  });

  it('gives no picture to a word another one turns round', () => {
    expect(topicIcon('infant_deaths_per_1000_live_births', 'demographics')).toBeNull();
    expect(topicIcon('non_agricultural_land', 'land')).toBeNull();
    expect(topicIcon('divorces', 'demographics')).toBeNull();
  });

  it('reads a word only where it means its picture', () => {
    expect(topicIcon('live_births', 'demographics')).toBe('child_care');
    // New firms, life expectancy at birth, primary care, factory clinics.
    expect(topicIcon('births_total', 'economy')).toBeNull();
    expect(topicIcon('life_expectancy_birth', 'health')).toBeNull();
    expect(topicIcon('providers_primary_care', 'health')).toBeNull();
    expect(topicIcon('enterprise_dispensaries', 'health')).toBeNull();
    expect(topicIcon('school_medical_practices', 'health')).toBeNull();
    expect(topicIcon('providers_rehabilitation', 'health')).toBeNull();
    expect(topicIcon('pupils_students', 'labour')).toBe('school');
    expect(topicIcon('less_than_primary', 'education')).toBeNull();
    // Money for a thing is money.
    expect(topicIcon('turnover_per_employee', 'economy')).toBe('payments');
    expect(topicIcon('education_spend_per_pupil', 'education')).toBe('payments');
    expect(topicIcon('agriculture', 'public-money')).toBeNull();
  });

  it("falls back to the category's icon", () => {
    expect(indicatorIcon('deaths', 'demographics')).toBe(categoryIcon('demographics'));
    expect(indicatorIcon(undefined, 'health')).toBe(categoryIcon('health'));
    expect(indicatorIcon('toString', undefined)).toBe(categoryIcon(null));
    expect(indicatorIcon('hospitals', 'health')).toBe('local_hospital');
  });
});
