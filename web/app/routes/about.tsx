import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Quakes } from '~/about/Quakes'
import { Footer, repo } from '~/components/Footer'
import { Nav } from '~/components/Nav'
import { page } from '~/lib/page'

export const meta = () =>
  page(
    'About | Foreshake',
    'How Foreshake was made, where its recordings come from, what it can’t do, and who made it.',
  )

const networks = [
  ['New Zealand', 'GeoNet, GNS Science', 'https://doi.org/10.21420/G19Y-9D40'],
  [
    'California',
    'Southern California Seismic Network, through SCEDC',
    'https://doi.org/10.7914/SN/CI',
  ],
  ['Italy', 'Rete Sismica Nazionale, INGV', 'https://doi.org/10.13127/SD/X0FXnH7QfY'],
  ['Chile', 'Red Sismológica Nacional, Universidad de Chile', 'https://doi.org/10.7914/SN/C1'],
  [
    'Romania',
    'Romanian Seismic Network, National Institute for Earth Physics',
    'https://doi.org/10.7914/SN/RO',
  ],
  ['Alaska', 'Alaska Geophysical Network, through EarthScope', 'https://doi.org/10.7914/SN/AK'],
]
const partners = [
  ['AV', 'https://doi.org/10.7914/SN/AV'],
  ['AT', 'https://doi.org/10.7914/SN/AT'],
  ['II', 'https://doi.org/10.7914/SN/II'],
  ['IU', 'https://doi.org/10.7914/SN/IU'],
]

// On a wide screen the heading stands beside its text.
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-14 border-t border-mantle/20 pt-6 xl:mt-16 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-x-12">
      <h2 className="sharp text-2xl font-semibold text-balance">{title}</h2>
      <div className="prose mt-4 xl:mt-0">{children}</div>
    </section>
  )
}

export default function About() {
  return (
    <div className="daylight flex min-h-svh flex-col bg-surface text-mantle">
      <Nav />
      <main className="px-5 pt-8 md:px-12 md:pt-16">
        <h1 className="sharp max-w-4xl text-4xl leading-[1.05] font-semibold text-balance md:text-6xl">
          Bucharest gets about 25 seconds. I wanted to see what a model could do with them.
        </h1>
        <div className="prose mt-10">
          <p>
            The strong quakes in Romania come from Vrancea, more than 100 km under the bend of the
            Carpathians. That depth is dangerous and also gives a little time: the first wave comes
            up well before the one that does the damage. Between three stations agreeing and the
            strong wave reaching Bucharest there are 25 seconds for a typical deep quake there, and
            there would have been about 30 in 1977, with the stations that exist today.
          </p>
          <p>
            Foreshake is my attempt at using those seconds. It learns from quakes in New Zealand,
            California, Italy and Chile, and I tested it on Romania and Alaska, which it had never
            seen. The{' '}
            <Link to="/research/how-it-works" viewTransition>
              method is written up here
            </Link>
            , and all the code and the trained networks are <a href={repo}>on GitHub</a>.
          </p>
        </div>
        <Quakes />
        <Section title="Please don’t rely on it">
          <p>
            It isn’t connected to a live network and nobody has checked it apart from me. In
            Romania, official emergency alerts come through{' '}
            <a href="https://ro-alert.ro/">RO-ALERT</a>, and information about quakes from the{' '}
            <a href="https://www.infp.ro/">National Institute for Earth Physics</a>.
          </p>
        </Section>
        <Section title="Where it falls short">
          <ul>
            <li>
              It locates quakes no better than the classical method. After five seconds the median
              error is 16 km in Romania and 19 km in Alaska.
            </li>
            <li>
              Large quakes come out too small in the first seconds. The two magnitude 7.1 quakes in
              Alaska read 5.7 and 6.0 at five seconds.
            </li>
            <li>
              Romania’s result where there is no station looks better than it should, because up to
              seven instruments stand within a kilometre of each other at Ploștina. Without those
              places the gain over the classical method drops from 31% to 24%.
            </li>
            <li>
              At five seconds, 13% of the Romanian quakes and 37% of the Alaskan ones had not been
              confirmed by three stations yet. Counting only the confirmed ones, the gain in Alaska
              drops from 37% to 23%.
            </li>
            <li>It has only been tested on recordings, never on a live stream.</li>
          </ul>
        </Section>
        <Section title="The recordings">
          <p>
            Every signal on this site was recorded by one of these networks, which make them public.
            The recordings belong to them and are not covered by the licence of the code. The
            replays, their sounds and the guessing page use short pieces, reduced to between ten and
            fifty values a second, and one of the notes has thirty seconds from two stations in
            Alaska.
          </p>
          <ul>
            {networks.map(([region, name, link]) => (
              <li key={region}>
                {region}: <a href={link}>{name}</a>
                {region === 'Alaska' && (
                  <>
                    , with stations from{' '}
                    {partners.map(([code, doi], i) => (
                      <span key={code}>
                        {i > 0 && (i === partners.length - 1 ? ' and ' : ', ')}
                        <a href={doi}>{code}</a>
                      </span>
                    ))}
                  </>
                )}
              </li>
            ))}
          </ul>
          <p>
            Locations and magnitudes come from the same institutions, and from the{' '}
            <a href="https://earthquake.usgs.gov/">USGS</a> for Chile, Alaska, the quake on the
            front page and the older ones from Vrancea. Wave speeds inside the Earth follow the
            iasp91 model.
          </p>
        </Section>
        <Section title="The map">
          <p>
            The mountains and the depth of the sea are{' '}
            <a href="https://doi.org/10.25921/fd45-gt74">ETOPO 2022</a> by NOAA, with the mountains
            drawn eight times taller than they are. The colours are{' '}
            <a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX IT Services, which contains
            modified Copernicus Sentinel data from 2016 and 2017. I changed their tone to fit the
            site. The rivers and lakes in Romania are from{' '}
            <a href="https://esa-worldcover.org/en">ESA WorldCover</a> (© ESA WorldCover project,
            contains modified Copernicus Sentinel data from 2021 processed by the ESA WorldCover
            consortium). Both are shared under{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
          </p>
          <p>
            The city lights are what NASA’s satellites saw in 2016, in the{' '}
            <a href="https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps">
              Black Marble
            </a>{' '}
            maps, taken from its Global Imagery Browse Services. The sun stands where it was at that
            hour, and four of the five replays happened in the dark. The mountains would be black
            then, so I added a faint light that wasn’t there. On the front page the hours after the
            quake pass faster, until the sun comes up.
          </p>
        </Section>
        <Section title="About this site">
          <p>
            There is no server behind it. The answers in the replays were computed once with the
            finished model, including the ones with a station switched off, and your browser only
            draws them. The waves on the 3D block move at the speed the Earth model gives. The
            letters on the front page shake with real recordings of the November quake, one station
            at a time, four times faster than it happened. The line you scroll that page with is the
            recording from Bucharest. The sounds in the replays are recordings too, played thirty
            times faster, because the ground moves too slowly to be heard.
          </p>
        </Section>
        <Section title="Who made it">
          <p>
            I’m Andrei Condrea. If you find a mistake or have a question, write to me at{' '}
            <a href="mailto:condrea.andrey777@gmail.com">condrea.andrey777@gmail.com</a>.
          </p>
        </Section>
      </main>
      <Footer />
    </div>
  )
}
