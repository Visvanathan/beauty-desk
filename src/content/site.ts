/**
 * Static website copy: everything on the public pages that isn't stored in the database.
 * Edit the words here; the pages pick them up. Contact details, the academy name and the
 * tagline still come from Admin → Settings, and courses come from Admin → Courses.
 */

const img = (id: string, w = 1200) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export const IMAGES = {
  hero: img("photo-1522335789203-aabd1fc54bc9", 1400),
  studio: img("photo-1560066984-138dadb4c035"),
  makeup: img("photo-1487412947147-5cebf100ffc2"),
  hair: img("photo-1562322140-8baeececf3df"),
  nails: img("photo-1604654894610-df63bc536371"),
  skin: img("photo-1570172619644-dfd03ed5d881"),
  brushes: img("photo-1512496015851-a90fb38ba796"),
  products: img("photo-1596462502278-27bfdc403348"),
  salon: img("photo-1516975080664-ed2fc6a32937"),
};

export const ANNOUNCEMENT = "Admissions open for the next batch · Free demo class every Saturday";

export const NAV = [
  { href: "/courses", label: "Courses" },
  { href: "/about", label: "About" },
  { href: "/trainers", label: "Trainers" },
  { href: "/gallery", label: "Gallery" },
  { href: "/contact", label: "Contact" },
];

export const HOME = {
  eyebrow: "Professional beauty education",
  title: ["Turn your passion", "into a profession."],
  intro:
    "Hands-on courses in makeup, hair, skin and nails, taught by working artists. Small batches, real practice on real models, and a portfolio you can show from your first month.",
  stats: [
    { value: "2,500+", label: "Students trained" },
    { value: "18", label: "Career courses" },
    { value: "90%", label: "Hours spent practising" },
    { value: "4.9★", label: "Average student rating" },
  ],
  crafts: [
    { title: "Makeup artistry", text: "Everyday, editorial and bridal looks, from skin prep to the final setting spray.", image: IMAGES.makeup },
    { title: "Hair styling", text: "Cutting, colouring, blow-drys and bridal updos, with salon-grade tools.", image: IMAGES.hair },
    { title: "Skin & aesthetics", text: "Facials, skin analysis and clean-up routines grounded in skin science.", image: IMAGES.skin },
    { title: "Nail art", text: "Gel, acrylic and extension work, plus the hygiene standards clients expect.", image: IMAGES.nails },
  ],
  pillars: [
    { title: "Practice from week one", text: "Most of your time is spent with a brush in your hand, not watching slides. Every module ends with work on a live model." },
    { title: "Batches of twelve or fewer", text: "Your trainer sees your work, corrects your technique and knows your name. Nobody gets lost at the back of the room." },
    { title: "Pro kit included", text: "Career courses include a professional starter kit, so you practise with the same products you'll use with clients." },
    { title: "Certificate and portfolio", text: "Graduate with a certificate, a photographed portfolio and the confidence to take your first paid booking." },
  ],
  steps: [
    { title: "Talk to a counsellor", text: "Tell us what you'd like to learn. We'll suggest the right course, batch and timing." },
    { title: "Attend a free demo", text: "Visit the studio, meet a trainer and try a short hands-on session before you decide." },
    { title: "Enrol and get your kit", text: "Pick a payment plan that suits you. Your kit and timetable are ready on day one." },
    { title: "Learn, practise, graduate", text: "Build skills week by week, assemble your portfolio and step out career-ready." },
  ],
  testimonials: [
    { quote: "I came in loving makeup and left with my first ten bridal bookings. The trainers pushed me to practise until it felt natural.", name: "Priya S.", course: "Professional Makeup Artistry" },
    { quote: "Small batches made all the difference. My trainer corrected my technique every single class, and I opened my own studio six months later.", name: "Ananya R.", course: "Advanced Hair Styling" },
    { quote: "I was nervous about starting at 34. Everyone was patient and practical. Now nail art is my full-time income.", name: "Meena K.", course: "Nail Art & Extensions" },
  ],
  faqs: [
    { q: "Do I need any experience to join?", a: "No. Our foundation courses start from the very basics. Advanced courses suit people who already work in beauty and want to sharpen their skills." },
    { q: "How long are the courses?", a: "Short courses run from one to four weeks. Career courses run from three to six months, with weekday and weekend batches." },
    { q: "Can I pay in instalments?", a: "Yes. Most career courses can be paid in two to four instalments. Your counsellor will share the exact plan before you enrol." },
    { q: "Will I get a certificate?", a: "Yes. You receive a certificate when you complete the course with at least 80% attendance and pass the final practical assessment." },
    { q: "Do you help with jobs or freelancing?", a: "We share salon openings, run portfolio shoots and teach you how to price, market and book your own clients." },
  ],
};

export const ABOUT = {
  title: "A studio built for learning by doing.",
  intro:
    "We started as a small makeup studio that kept getting the same question from clients: “Can you teach me?” Today we're a full academy, but the idea hasn't changed. You learn a craft best with your hands, beside someone who does it for a living.",
  story: [
    "Every course is designed by working artists and updated each year to match what salons, brides and clients actually ask for. We teach the techniques, and also the habits that build a career: hygiene, consultation, timekeeping and how to price your work.",
    "Our studio is set up like a real salon, with professional lighting, stations and products, so the move from classroom to client feels like a small step rather than a leap.",
  ],
  values: [
    { title: "Hands first", text: "Theory supports practice, never the other way round." },
    { title: "Honest feedback", text: "Kind, specific and given every class, so you improve fast." },
    { title: "Clean and safe", text: "Salon-grade hygiene is taught and checked from day one." },
    { title: "Career-minded", text: "Pricing, portfolios and client care are part of every course." },
  ],
};

export const GALLERY = [
  { image: IMAGES.makeup, caption: "Bridal makeup practical" },
  { image: IMAGES.hair, caption: "Hair styling session" },
  { image: IMAGES.nails, caption: "Gel nail art" },
  { image: IMAGES.skin, caption: "Skin care module" },
  { image: IMAGES.brushes, caption: "Kit and tools" },
  { image: IMAGES.studio, caption: "Our training studio" },
  { image: IMAGES.products, caption: "Product knowledge class" },
  { image: IMAGES.salon, caption: "Salon floor practice" },
  { image: IMAGES.hero, caption: "Portfolio shoot day" },
];

export const TRAINERS_FALLBACK = [
  { name: "Lead makeup trainer", role: "Bridal & editorial makeup", text: "Over a decade of bridal and fashion work, and the patience to break every look into steps you can repeat." },
  { name: "Senior hair educator", role: "Cutting, colour & styling", text: "Trained in international techniques and known for making precision cutting feel approachable." },
  { name: "Skin & nail specialist", role: "Aesthetics and nail art", text: "Combines skin science with creative nail design, with a strong focus on hygiene and client safety." },
];

export const SERVICES = [
  { title: "Bridal makeup", price: "From ₹15,000", text: "Trial session, HD or airbrush makeup, draping and hairstyling on the day." },
  { title: "Party & occasion makeup", price: "From ₹3,500", text: "Engagements, receptions, festivals and photo shoots." },
  { title: "Hair styling", price: "From ₹1,200", text: "Blow-dry, curls, updos and occasion styling." },
  { title: "Facials & skin care", price: "From ₹1,500", text: "Clean-ups, hydrating facials and skin consultations." },
  { title: "Nail art", price: "From ₹800", text: "Gel polish, nail art and extensions." },
  { title: "Student-led sessions", price: "Special rates", text: "Supervised services by senior students, at reduced prices." },
];

/** A stock photo for a course that has no image of its own, picked from its name or category. */
export function courseImage(image: string | null | undefined, ...words: string[]) {
  if (image) return image;
  const text = words.join(" ").toLowerCase();
  if (/nail/.test(text)) return IMAGES.nails;
  if (/hair/.test(text)) return IMAGES.hair;
  if (/skin|facial|aesthetic/.test(text)) return IMAGES.skin;
  if (/bridal/.test(text)) return IMAGES.makeup;
  if (/makeup|make-up/.test(text)) return IMAGES.brushes;
  return IMAGES.products;
}
