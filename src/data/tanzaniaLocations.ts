/**
 * Orodha rasmi ya Mikoa na Wilaya zote za Jamhuri ya Muungano wa Tanzania
 */

export const TANZANIA_LOCATIONS: Record<string, string[]> = {
  'Arusha': [
    'Arusha City',
    'Arusha DC',
    'Karatu',
    'Longido',
    'Meru',
    'Monduli',
    'Ngorongoro'
  ],
  'Dar es Salaam': [
    'Ilala',
    'Kinondoni',
    'Temeke',
    'Kigamboni',
    'Ubungo'
  ],
  'Dodoma': [
    'Dodoma City',
    'Bahi',
    'Chamwino',
    'Chemba',
    'Kondoa',
    'Kongwa',
    'Mpwapwa'
  ],
  'Geita': [
    'Geita Town',
    'Geita DC',
    'Bukombe',
    'Chato',
    'Mbogwe',
    'Nyang\'hwale'
  ],
  'Iringa': [
    'Iringa Municipal',
    'Iringa DC',
    'Kilolo',
    'Mufindi',
    'Mafinga Town'
  ],
  'Kagera': [
    'Bukoba Municipal',
    'Bukoba DC',
    'Biharamulo',
    'Karagwe',
    'Kyerwa',
    'Missenyi',
    'Muleba',
    'Ngara'
  ],
  'Katavi': [
    'Mpanda Municipal',
    'Mpanda DC',
    'Mlele',
    'Tanganyika'
  ],
  'Kigoma': [
    'Kigoma-Ujiji Municipal',
    'Kigoma DC',
    'Buhigwe',
    'Kakonko',
    'Kasulu Town',
    'Kasulu DC',
    'Kibondo',
    'Uvinza'
  ],
  'Kilimanjaro': [
    'Moshi Municipal',
    'Moshi DC',
    'Hai',
    'Mwanga',
    'Rombo',
    'Same',
    'Siha'
  ],
  'Lindi': [
    'Lindi Municipal',
    'Lindi DC',
    'Kilwa',
    'Liwale',
    'Nachingwea',
    'Ruangwa'
  ],
  'Manyara': [
    'Babati Town',
    'Babati DC',
    'Hanang',
    'Kiteto',
    'Mbulu Town',
    'Mbulu DC',
    'Simanjiro'
  ],
  'Mara': [
    'Musoma Municipal',
    'Musoma DC',
    'Bunda Town',
    'Bunda DC',
    'Butiama',
    'Rorya',
    'Serengeti',
    'Tarime Town',
    'Tarime DC'
  ],
  'Mbeya': [
    'Mbeya City',
    'Mbeya DC',
    'Chunya',
    'Kyela',
    'Mbarali',
    'Rungwe'
  ],
  'Morogoro': [
    'Morogoro Municipal',
    'Morogoro DC',
    'Gairo',
    'Ifakara Town',
    'Kilombero',
    'Kilosa',
    'Malinyi',
    'Mlimba',
    'Ulanga'
  ],
  'Mtwara': [
    'Mtwara Municipal',
    'Mtwara DC',
    'Masasi Town',
    'Masasi DC',
    'Nanyamba Town',
    'Nanyumbu',
    'Newala Town',
    'Newala DC',
    'Tandahimba'
  ],
  'Mwanza': [
    'Ilemela',
    'Nyamagana',
    'Kwimba',
    'Magu',
    'Misungwi',
    'Sengerema',
    'Ukerewe'
  ],
  'Njombe': [
    'Njombe Town',
    'Njombe DC',
    'Makambako Town',
    'Ludewa',
    'Makete',
    'Wanging\'ombe'
  ],
  'Pwani': [
    'Kibaha Town',
    'Kibaha DC',
    'Bagamoyo',
    'Chalinze',
    'Kibiti',
    'Kisarawe',
    'Mafia',
    'Mkuranga',
    'Rufiji'
  ],
  'Rukwa': [
    'Sumbawanga Municipal',
    'Sumbawanga DC',
    'Kalambo',
    'Nkasi'
  ],
  'Ruvuma': [
    'Songea Municipal',
    'Songea DC',
    'Madaba',
    'Mbinga Town',
    'Mbinga DC',
    'Namtumbo',
    'Nyasa',
    'Tunduru'
  ],
  'Shinyanga': [
    'Shinyanga Municipal',
    'Shinyanga DC',
    'Kahama Municipal',
    'Kishapu',
    'Msalala',
    'Ushetu'
  ],
  'Simiyu': [
    'Bariadi Town',
    'Bariadi DC',
    'Busega',
    'Itilima',
    'Maswa',
    'Meatu'
  ],
  'Singida': [
    'Singida Municipal',
    'Singida DC',
    'Ikungi',
    'Iramba',
    'Itigi',
    'Manyoni',
    'Mkalama'
  ],
  'Songwe': [
    'Vwawa',
    'Mbozi',
    'Ileje',
    'Momba',
    'Songwe'
  ],
  'Tabora': [
    'Tabora Municipal',
    'Uyui',
    'Igunga',
    'Kaliua',
    'Nzega Town',
    'Nzega DC',
    'Sikonge',
    'Urambo'
  ],
  'Tanga': [
    'Tanga City',
    'Handeni Town',
    'Handeni DC',
    'Kilindi',
    'Korogwe Town',
    'Korogwe DC',
    'Lushoto',
    'Mkinga',
    'Muheza',
    'Pangani'
  ],
  'Zanzibar Mjini Magharibi': [
    'Mjini',
    'Magharibi A',
    'Magharibi B'
  ],
  'Kaskazini Pemba': [
    'Wete',
    'Micheweni'
  ],
  'Kusini Pemba': [
    'Chake Chake',
    'Mkoani'
  ],
  'Kaskazini Unguja': [
    'Kaskazini A',
    'Kaskazini B'
  ],
  'Kusini Unguja': [
    'Kati',
    'Kusini'
  ]
};

export const TANZANIA_REGION_LIST = Object.keys(TANZANIA_LOCATIONS);

export function getDistrictsByRegion(region: string): string[] {
  if (!region) return [];
  return TANZANIA_LOCATIONS[region] || [];
}
