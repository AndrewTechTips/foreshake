/** Where the site lives, for the addresses that have to be written in full. */
export const site = 'https://andrewtechtips.github.io/foreshake'

const earth =
  'A cut block of the Earth under the Carpathians, with a wave spreading from an earthquake'

/** Title, description and picture, for search results and for the card people see when they share a link. */
export const page = (
  title: string,
  description: string,
  card = { file: 'card.jpg', alt: earth }, // made by cards.mjs
) => [
  { title },
  { name: 'description', content: description },
  { property: 'og:title', content: title },
  { property: 'og:description', content: description },
  { property: 'og:image', content: `${site}/${card.file}` },
  { property: 'og:image:alt', content: card.alt },
]
