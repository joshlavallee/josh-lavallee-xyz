import type { PlaceId } from './layout'

/** Everything the village says about Josh. Edit this file to change what the signs read. */
export interface SignLink { label: string; address: string }

export interface Sign {
  id: string
  place: PlaceId
  /** Painted on the board. */
  title: string
  caption: string
  /** Shown one at a time when the sign is read. */
  pages: string[]
  link?: SignLink
  x: number
  z: number
  /** Direction the board faces, in radians: 0 is south, towards the entrance. */
  facing: number
}

export const SIGNS: readonly Sign[] = [
  {
    id: 'welcome', place: 'gate', title: 'Welcome', caption: 'Start here', x: -3.6, z: 41.5, facing: 0.45,
    pages: [
      'Welcome to Winnie’s Woods! Josh Lavallee lives here with Winnie, a goldendoodle who thinks every visitor came to see her.',
      'Each house is a chapter of Josh’s career. The path runs clockwise: photography first, then school, then software. The Great Tree at the top is today.',
      'Glowing acorns hold the skills Josh picked up on the way. There are plenty to find, and Winnie will fetch if you throw her ball.',
    ],
  },
  {
    id: 'about', place: 'home', title: 'Josh Lavallee', caption: 'Mission Tech Lead at Skip', x: 20.2, z: 32.6, facing: -1.1,
    pages: [
      'Josh is a software developer in Winnipeg, Manitoba, with over 5 years of experience building fast, intuitive interfaces with React.',
      'A relentless learner and a collaborative teammate, he likes creative problem solving and work that shows results.',
      'He builds with TypeScript, JavaScript, Java, C# and SQL, and reaches for Three.js and Blender when a page deserves a third dimension.',
    ],
  },
  {
    id: 'winnie', place: 'home', title: 'Winnie', caption: 'Very good dog', x: 31, z: 27, facing: -1.68,
    pages: [
      'Winnie: goldendoodle, head of morale, owner of one pink harness.',
      'Career highlight: Bring Your Dog to Work Day at Skip’s Winnipeg office. By all accounts she had the best day.',
      'Throw her ball and she will bring it back. Stand close and you can pet her, which is strongly recommended.',
    ],
  },
  {
    id: 'yoshigrams', place: 'studio', title: 'Yoshigrams', caption: '2012 – 2020', x: -20.6, z: 30, facing: 0.5,
    pages: [
      'Photographer & Social Media Strategist. Freelance, February 2012 to October 2020, around Winnipeg.',
      'Grew an Instagram following of over 9,000 people within three years, 95% of them in Winnipeg.',
      'Built and ran a website with its own print shop, sending prints and books across Canada and abroad.',
    ],
    link: { label: 'See @yoshigrams on Instagram', address: 'https://www.instagram.com/yoshigrams/' },
  },
  {
    id: 'yoshigrams-partners', place: 'studio', title: 'On the wall', caption: 'Partners & features', x: -25.8, z: 37.6, facing: 2.2,
    pages: [
      'Worked with Skip the Dishes, Jackson Springs, Oak & Oar, Thermëa, Soundset Music Festival and Travel Manitoba.',
      'Featured by Sony Alpha, Travel Manitoba, Tourism Winnipeg, CBC, Explore Minnesota and Explore Canada.',
    ],
  },
  {
    id: 'rrc', place: 'school', title: 'RRC Polytech', caption: '2018 – 2021', x: -35.4, z: 3.6, facing: 0.95,
    pages: [
      'Diploma in Business Information Technology, 2019 to 2021, finished with a 4.45 GPA. An introductory certificate in 2018 came first, with a 4.50.',
      'Web development, data structures and algorithms, Java and C#, SQL databases, and object-oriented analysis and design.',
      'Business was part of it too: management, accounting, statistics and communications.',
    ],
  },
  {
    id: 'bold-coop', place: 'shop', title: 'Bold Commerce', caption: 'Co-op, 2020', x: -15.4, z: -11.6, facing: 1.0,
    pages: [
      'Software Developer, co-op. September to December 2020.',
      'Maintained e-commerce apps in JavaScript, React and PHP, and wrote end-to-end tests for them with CodeceptJS.',
      'Also ran team stand-ups and retrospectives, and wrote documentation people could actually use.',
    ],
  },
  {
    id: 'bold', place: 'shop', title: 'Bold Commerce', caption: '2021 – 2022', x: -20.3, z: -18.6, facing: -0.3,
    pages: [
      'Software Developer. June 2021 to November 2022.',
      'Helped move the code base from JavaScript to TypeScript, and led that effort on high-traffic pages. It shipped on schedule.',
      'Gave a company-wide lunch and learn, sharing what he had been teaching himself.',
      'Tools of the trade: TypeScript, React, PHP, Laravel, Algolia, Contentful and Bazaarvoice.',
    ],
  },
  {
    id: 'skip-junior', place: 'lodge', title: 'Skip', caption: 'Junior, 2022 – 2023', x: 8.6, z: 3.4, facing: -1.2,
    pages: ['Junior React Developer. December 2022 to October 2023, working remotely.', 'The first of four roles at Skip. Follow the path up the hill for the rest.'],
  },
  {
    id: 'skip-intermediate', place: 'lodge', title: 'Skip', caption: 'Intermediate, 2023 – 2025', x: 15.6, z: -3.6, facing: -1.1,
    pages: ['Intermediate React Developer. November 2023 to October 2025.', 'Two years, and a step further up the hill.'],
  },
  {
    id: 'skip-senior', place: 'lodge', title: 'Skip', caption: 'Senior, 2025 – 2026', x: 24.6, z: -11.4, facing: -1.1,
    pages: [
      'Senior React Developer. November 2025 to August 2026.',
      'Turned mockups into working features with TypeScript, React, Next.js and GraphQL, connected to REST APIs and content systems such as Strapi.',
      'Coordinated frequent releases between product managers and QA, and tracked down the critical bugs.',
      'Mentored junior developers, and kept the documentation that helps new people find their feet.',
    ],
  },
  {
    id: 'skip-lead', place: 'tree', title: 'Skip', caption: 'Mission Tech Lead, today', x: 4.8, z: -37, facing: -0.35,
    pages: [
      'Mission Tech Lead. August 2026 to today.',
      'Works with the business owner from the first definition of a problem, testing assumptions and feasibility before anything reaches a roadmap.',
      'Acts as solution architect on larger initiatives: the approach, the dependencies and the sizing across services and teams.',
      'Scoped, built and delivered improvements across search, menu, promotions and rewards, moving between code bases to wherever the problem lives.',
      'Wrote the discovery documentation standard the workstream now uses, and adds analytics where nothing was being measured.',
    ],
  },
  {
    id: 'tunes', place: 'tree', title: 'Old carving', caption: 'It hums a little', x: -4.8, z: -40, facing: 0.6,
    pages: [
      'Two tunes are carved into the bark. The flute has five notes.',
      'Dusk and Dawn: 1 3 5 4 2. It asks the sun and moon to trade places.',
      'Zoomies: 5 5 3 1. Stand well clear of the dog.',
    ],
  },
  {
    id: 'linkedin', place: 'plaza', title: 'LinkedIn', caption: 'The full story', x: -5.2, z: 17, facing: 0.7,
    pages: ['Josh’s whole work history, and the best way to get in touch.'],
    link: { label: 'Open LinkedIn', address: 'https://www.linkedin.com/in/josh-lavallee/' },
  },
  {
    id: 'instagram', place: 'plaza', title: 'Instagram', caption: '@yoshigrams', x: -6.2, z: 6.6, facing: 1.1,
    pages: ['Winnipeg and beyond, one photograph at a time.'],
    link: { label: 'Open Instagram', address: 'https://www.instagram.com/yoshigrams/' },
  },
  {
    id: 'github', place: 'plaza', title: 'GitHub', caption: '@joshlavallee', x: 5.4, z: 17, facing: -0.7,
    pages: ['The code behind the experiments, this forest’s older relatives included.'],
    link: { label: 'Open GitHub', address: 'https://github.com/joshlavallee' },
  },
  {
    // Add `link` once the address is known, and this sign works like the others.
    id: 'facebook', place: 'plaza', title: 'Facebook', caption: 'Paint still wet', x: 7, z: 7.6, facing: -1.1,
    pages: ['This sign was only just put up, and the address is not painted on yet. LinkedIn is right across the plaza.'],
  },
  {
    id: 'play-fetch', place: 'workshop', title: 'Fetch', caption: 'A game for one dog', x: 30.6, z: 12.4, facing: -1.0,
    pages: ['Throw a ball, a frisbee or a stick for a dog who never gets tired. Winnie insists she was not consulted.'],
    link: { label: 'Play Fetch', address: '/fetch' },
  },
  {
    id: 'play-peg', place: 'workshop', title: 'Particle Peg', caption: 'Winnipeg in particles', x: 35.4, z: 10.6, facing: -2.0,
    pages: ['Winnipeg landmarks, rebuilt from thousands of particles you can push around.'],
    link: { label: 'Visit Particle Peg', address: '/particlepeg' },
  },
  {
    id: 'play-space', place: 'workshop', title: 'Lost in Space', caption: 'Mind the tether', x: 37.2, z: 3.7, facing: -0.9,
    pages: ['An astronaut tethered to a ship above a living, storm-covered planet, inspired by a scene in Project Hail Mary.'],
    link: { label: 'Go to space', address: '/lost-in-space' },
  },
]

export interface Skill { id: string; name: string; note: string; x: number; z: number; /** Height above the ground or platform. */ y?: number }

export const SKILLS: readonly Skill[] = [
  { id: 'typescript', name: 'TypeScript', note: 'The everyday language, at Bold and at Skip.', x: 0, z: 28 },
  { id: 'javascript', name: 'JavaScript', note: 'Where it all started.', x: -13, z: 41 },
  { id: 'react', name: 'React', note: 'Over five years of building interfaces with it.', x: 16.4, z: -24.5 },
  { id: 'nextjs', name: 'Next.js', note: 'The framework behind the work at Skip.', x: 27, z: -27.5 },
  { id: 'threejs', name: 'Three.js', note: 'You are standing in it.', x: 44, z: 12.5 },
  { id: 'graphql', name: 'GraphQL', note: 'Ask for exactly what you need.', x: 41.6, z: -22 },
  { id: 'java', name: 'Java', note: 'Learned at RRC Polytech, still in use.', x: -46.5, z: -1 },
  { id: 'csharp', name: 'C#', note: 'Two years of object-oriented practice.', x: -43, z: 14 },
  { id: 'sql', name: 'SQL', note: 'Every good village keeps records.', x: -17, z: 10 },
  { id: 'php', name: 'PHP', note: 'Kept the shops open at Bold Commerce.', x: -34, z: -25 },
  { id: 'strapi', name: 'Strapi', note: 'Content for the people who write it.', x: 2, z: -13 },
  { id: 'contentful', name: 'Contentful', note: 'Content again, at Bold this time.', x: -13, z: -30.7 },
  { id: 'git', name: 'Git', note: 'Remembers everything, even that commit.', x: 12.5, z: 45 },
  { id: 'blender', name: 'Blender', note: 'For giving ideas a shape.', x: 34, z: -38 },
]
