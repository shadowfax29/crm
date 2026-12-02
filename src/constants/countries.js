// Country name -> international calling code, for auto-selecting the
// calling code when a POC/HQ country is chosen on contact forms.
export const COUNTRY_CALLING_CODES = {
  'Afghanistan': '+93', 'Albania': '+355', 'Algeria': '+213', 'Argentina': '+54',
  'Australia': '+61', 'Austria': '+43', 'Bahrain': '+973', 'Bangladesh': '+880',
  'Belgium': '+32', 'Brazil': '+55', 'Bulgaria': '+359', 'Cambodia': '+855',
  'Canada': '+1', 'Chile': '+56', 'China': '+86', 'Colombia': '+57',
  'Croatia': '+385', 'Czech Republic': '+420', 'Denmark': '+45', 'Egypt': '+20',
  'Estonia': '+372', 'Finland': '+358', 'France': '+33', 'Germany': '+49',
  'Ghana': '+233', 'Greece': '+30', 'Hong Kong': '+852', 'Hungary': '+36',
  'India': '+91', 'Indonesia': '+62', 'Iran': '+98', 'Iraq': '+964',
  'Ireland': '+353', 'Israel': '+972', 'Italy': '+39', 'Japan': '+81',
  'Jordan': '+962', 'Kazakhstan': '+7', 'Kenya': '+254', 'Kuwait': '+965',
  'Latvia': '+371', 'Lebanon': '+961', 'Lithuania': '+370', 'Malaysia': '+60',
  'Mexico': '+52', 'Morocco': '+212', 'Myanmar': '+95', 'Nepal': '+977',
  'Netherlands': '+31', 'New Zealand': '+64', 'Nigeria': '+234', 'Norway': '+47',
  'Oman': '+968', 'Pakistan': '+92', 'Philippines': '+63', 'Poland': '+48',
  'Portugal': '+351', 'Qatar': '+974', 'Romania': '+40', 'Russia': '+7',
  'Saudi Arabia': '+966', 'Serbia': '+381', 'Singapore': '+65', 'Slovakia': '+421',
  'South Africa': '+27', 'South Korea': '+82', 'Spain': '+34', 'Sri Lanka': '+94',
  'Sweden': '+46', 'Switzerland': '+41', 'Taiwan': '+886', 'Thailand': '+66',
  'Turkey': '+90', 'UAE': '+971', 'Ukraine': '+380', 'United Kingdom': '+44',
  'United States': '+1', 'Vietnam': '+84',
}

export const COUNTRY_OPTIONS = Object.keys(COUNTRY_CALLING_CODES).sort()

export const callingCodeForCountry = (country) => COUNTRY_CALLING_CODES[country] || ''

// Typical national significant-number length (digits only, no country code) per country.
// Used to cap and validate the contact number once a calling code is chosen.
const COUNTRY_PHONE_LENGTH = {
  'Afghanistan': 9, 'Albania': 9, 'Algeria': 9, 'Argentina': 10,
  'Australia': 9, 'Austria': 11, 'Bahrain': 8, 'Bangladesh': 10,
  'Belgium': 9, 'Brazil': 11, 'Bulgaria': 9, 'Cambodia': 9,
  'Canada': 10, 'Chile': 9, 'China': 11, 'Colombia': 10,
  'Croatia': 9, 'Czech Republic': 9, 'Denmark': 8, 'Egypt': 10,
  'Estonia': 8, 'Finland': 10, 'France': 9, 'Germany': 11,
  'Ghana': 9, 'Greece': 10, 'Hong Kong': 8, 'Hungary': 9,
  'India': 10, 'Indonesia': 11, 'Iran': 10, 'Iraq': 10,
  'Ireland': 9, 'Israel': 9, 'Italy': 10, 'Japan': 10,
  'Jordan': 9, 'Kazakhstan': 10, 'Kenya': 9, 'Kuwait': 8,
  'Latvia': 8, 'Lebanon': 8, 'Lithuania': 8, 'Malaysia': 10,
  'Mexico': 10, 'Morocco': 9, 'Myanmar': 9, 'Nepal': 10,
  'Netherlands': 9, 'New Zealand': 9, 'Nigeria': 10, 'Norway': 8,
  'Oman': 8, 'Pakistan': 10, 'Philippines': 10, 'Poland': 9,
  'Portugal': 9, 'Qatar': 8, 'Romania': 9, 'Russia': 10,
  'Saudi Arabia': 9, 'Serbia': 9, 'Singapore': 8, 'Slovakia': 9,
  'South Africa': 9, 'South Korea': 10, 'Spain': 9, 'Sri Lanka': 9,
  'Sweden': 9, 'Switzerland': 9, 'Taiwan': 9, 'Thailand': 9,
  'Turkey': 10, 'UAE': 9, 'Ukraine': 9, 'United Kingdom': 10,
  'United States': 10, 'Vietnam': 10,
}

export const maxPhoneLengthForCountry = (country) => COUNTRY_PHONE_LENGTH[country] || 10
