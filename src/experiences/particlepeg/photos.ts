export interface Photo { file: string; title: string }

export const PHOTOS: readonly Photo[] = [
  { file: 'canadian-museum-human-rights', title: 'Canadian Museum for Human Rights' },
  { file: 'esplanade-riel', title: 'Esplanade Riel' },
  { file: 'manitoba-legislative-building', title: 'Manitoba Legislative Building' },
  { file: 'saint-boniface-cathedral', title: 'Saint Boniface Cathedral' },
  { file: 'hotel-fort-gary', title: 'Hotel Fort Garry' },
  { file: 'assiniboine-park-bridge', title: 'Assiniboine Park Bridge' },
  { file: 'assiniboine-park-pavilion', title: 'Assiniboine Park Pavilion' },
  { file: 'exchange-district', title: 'Exchange District' },
]

/** Turns ?photo= into a valid position, wrapping in both directions. */
export const photoIndex = (value: string | number | null) => {
  const requested = Math.trunc(Number(value))
  return Number.isFinite(requested) ? ((requested % PHOTOS.length) + PHOTOS.length) % PHOTOS.length : 0
}
