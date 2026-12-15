import { Product } from '../types';
import { parseStringArray } from './productParsing';

export function isGeorgianText(text: string): boolean {
  return /[\u10A0-\u10FF]/.test(text);
}

/**
 * Generates 4 compelling, domain-specific Key Features for a product based on its title, description, and category.
 */
export function generateProductFeatures(
  prod: { title: string; description?: string; category?: string; price?: number },
  lang: string = 'en'
): string[] {
  const title = (prod.title || '').trim();
  const desc = (prod.description || '').trim();
  const combined = `${title} ${desc}`.toLowerCase();
  const isKa = lang === 'ka';

  // 1. Extract key highlights/sentences directly from product description if available
  if (desc && desc.length > 15) {
    const sentences = desc
      .split(/(?<=[.!?])\s+/)
      .map(s => s.replace(/^[\s*•\-–—►✔✓\d.)]+/, '').trim())
      .filter(s => s.length >= 12 && s.length <= 120 && !s.toLowerCase().startsWith('http'));

    if (sentences.length > 0) {
      return sentences.slice(0, 4).map((s) => {
        const clean = s.replace(/[.]+$/, '');
        return `${clean.charAt(0).toUpperCase() + clean.slice(1)}`;
      });
    }
  }

  // 2. Domain-specific rule matching using strict word boundaries so unrelated items (e.g. handbags, ceramics) never get gadget specs
  const feats: string[] = [];

  // Dash cam / Car Black Box
  if (/\b(?:black\s*box|dash\s*cam|car\s*camera|double\s*lens)\b/i.test(combined)) {
    if (isKa) {
      feats.push('170° ფართოკუთხიანი ორმაგი ლინზა (Front & Interior)');
      feats.push('Full HD 1080P მკაფიო ღამის ხედვა (Night Vision)');
      feats.push('G-სენსორი & ავარიული ჩაწერის ავტომატური ბლოკირება');
      feats.push('24-საათიანი პარკინგის მონიტორინგი & Loop Recording');
    } else {
      feats.push('Dual-lens 170° ultra-wide angle front & interior recording');
      feats.push('Full HD 1080P crystal-clear night vision sensors');
      feats.push('Built-in G-Sensor with emergency collision video lock');
      feats.push('24/7 parking surveillance mode & seamless loop recording');
    }
    return feats;
  }

  // Smart Bands / Biometric Fitness Trackers (never ordinary hair bands or fashion watches)
  if (/\b(?:smart\s*watch|smartwatch|fitness\s*tracker|heart\s*rate|hume\s*band|whoop|garmin|fitbit|biometric\s*tracker)\b/i.test(combined)) {
    if (isKa) {
      feats.push('გულისცემის, ჟანგბადის (SpO2) & ძილის ზუსტი მონიტორინგი');
      feats.push('100+ სპორტული რეჟიმი & აქტივობის ავტომატური აღრიცხვა');
      feats.push('წყალგაუმტარი კორპუსი & ულტრა-მსუბუქი დიზაინი');
      feats.push('ხანგრძლივი ელემენტის მუშაობა სწრაფი დამუხტვით');
    } else {
      feats.push('Continuous heart rate, SpO2 & sleep tracking');
      feats.push('Multi-sport workout & daily activity tracking modes');
      feats.push('Water-resistant build with lightweight comfort strap');
      feats.push('Long-lasting rechargeable battery with magnetic charging');
    }
    return feats;
  }

  // Microphones / Audio gear / PodMic / Rode (strictly whole words, never "ergonomic"/"ceramic")
  if (/\b(?:microphone|podmic|rode\b|condenser\s*mic|lavalier|xlr)\b/i.test(combined)) {
    if (isKa) {
      feats.push('სტუდიური ხარისხის სუფთა ხმის ჩაწერა');
      feats.push('ჩაშენებული Pop-ფილტრი და დაბალი ხმაურის კონსტრუქცია');
      feats.push('სტაბილური თავსებადობა კომპიუტერებთან და მიქშერებთან');
      feats.push('მარტივი კონტროლი და პრაქტიკული მონტაჟი');
    } else {
      feats.push('Studio-grade low-noise vocal & audio capture');
      feats.push('Integrated acoustic pop filtering & vibration isolation');
      feats.push('Versatile connectivity for computers & audio interfaces');
      feats.push('Intuitive on-body controls with durable metal housing');
    }
    return feats;
  }

  // Car Phone Holder / MagSafe Mount
  if (/\b(?:phone\s*holder|magsafe|car\s*mount)\b/i.test(combined)) {
    if (isKa) {
      feats.push('ძლიერი მაგნიტური ფიქსაცია უსწორმასწორო გზებზე');
      feats.push('MagSafe & სმარტფონებთან სტაბილური თავსებადობა');
      feats.push('360° რეგულირებადი ხედვის კუთხე');
      feats.push('მტკიცე სამაგრი ვიბრაციის გარეშე');
    } else {
      feats.push('Strong magnetic grip designed for secure mounting');
      feats.push('Compatible with MagSafe & modern smartphones');
      feats.push('360-degree adjustable viewing angles');
      feats.push('Stable anti-vibration mount for everyday driving');
    }
    return feats;
  }

  // Keyboards / Mechanical Keyboards
  if (/\b(?:keyboard|keychron|keycaps|mechanical\s+switch)\b/i.test(combined)) {
    if (isKa) {
      feats.push('ზუსტი მექანიკური კლავიშები კომფორტული ბეჭდვისთვის');
      feats.push('რეგულირებადი განათება და კომპაქტური განლაგება');
      feats.push('სტაბილური სადენიანი და უსადენო კავშირი');
      feats.push('Mac, Windows და მობილურ მოწყობილობებთან თავსებადობა');
    } else {
      feats.push('Responsive tactile keys engineered for comfortable typing');
      feats.push('Customizable backlighting in a clean desktop layout');
      feats.push('Reliable wired and wireless connectivity options');
      feats.push('Broad compatibility with macOS, Windows, and mobile devices');
    }
    return feats;
  }

  // Water bottles / Insulated Flasks
  if (/\b(?:water\s*bottle|thermos|hydration\s*flask|insulated\s*(?:bottle|flask|tumbler))\b/i.test(combined)) {
    if (isKa) {
      feats.push('ორმაგი ვაკუუმ-იზოლაცია სასმელის ტემპერატურის შესანარჩუნებლად');
      feats.push('BPA-Free უჟანგავი ფოლადის შიდა კორპუსი');
      feats.push('ჰერმეტული სახურავი გაჟონვისაგან დასაცავად');
      feats.push('კომფორტული ყოველდღიური ტარებისა და სპორტისთვის');
    } else {
      feats.push('Double-walled vacuum insulation to maintain drink temperature');
      feats.push('BPA-free stainless steel interior built for daily hydration');
      feats.push('Leak-resistant lid seal for travel, work, or gym bags');
      feats.push('Durable reusable construction sized for everyday carry');
    }
    return feats;
  }

  // Flashlight / Torch (never match "lightweight")
  if (/\b(?:flashlight|torch|lumens|headlamp|spotlight)\b/i.test(combined)) {
    if (isKa) {
      feats.push('მძლავრი განათების სხივი ფართო და შორი ხედვისთვის');
      feats.push('წყალგამძლე და მტკიცე მეტალის კორპუსი');
      feats.push('კომპაქტური ზომა მოსახერხებელი ტარებისთვის');
      feats.push('მრავალჯერადი დამუხტვა და ხანგრძლივი მუშაობა');
    } else {
      feats.push('High-output beam engineered for clear visibility');
      feats.push('Weather-resistant durable alloy housing');
      feats.push('Compact portable size for everyday or outdoor carry');
      feats.push('Convenient rechargeable power with multi-mode output');
    }
    return feats;
  }

  // Electronics / Tech Organizer Bags ONLY (never trigger on handbags, purses, totes, or general bags)
  if (
    /\b(?:sleeve|organizer|backpack|pouch|carrying\s*case)\b/i.test(combined) &&
    /\b(?:laptop|macbook|notebook|cable|charger|gadget|electronics|tablet|ipad|camera)\b/i.test(combined)
  ) {
    if (isKa) {
      feats.push('წყალგამძლე გარე ფენა და რბილი შიდა დაცვა');
      feats.push('მოწესრიგებული განყოფილებები კაბელებისა და მოწყობილობებისთვის');
      feats.push('მტკიცე ელვა-შესაკრავი და კომფორტული სატარებელი სახელური');
      feats.push('დამცავი შიდა ბალიშები ნაკაწრებისა და დარტყმისგან');
    } else {
      feats.push('Protective padded interior helps shield devices from bumps');
      feats.push('Dedicated compartments keep tech accessories neatly stored');
      feats.push('Smooth zipper closure and travel-friendly carry profile');
      feats.push('Durable exterior fabric built for commuting and travel');
    }
    return feats;
  }

  // Headphones / Earbuds / Speakers (strict whole-word checks, never "performance"/"balance")
  if (/\b(?:headphones?|earbuds?|earphones?|bluetooth\s*speaker|tws)\b/i.test(combined)) {
    if (isKa) {
      feats.push('მკაფიო აკუსტიკური ჟღერადობა და დაბალანსებული ბასი');
      feats.push('კომფორტული ერგონომიული დიზაინი ხანგრძლივი მოსმენისთვის');
      feats.push('სტაბილური უსადენო კავშირი და ჩაშენებული მიკროფონი');
      feats.push('პორტატული კონსტრუქცია და საიმედო ავტონომიური მუშაობა');
    } else {
      feats.push('Balanced acoustic tuning for music, calls, and media');
      feats.push('Ergonomic lightweight fit built for extended listening');
      feats.push('Stable wireless pairing with integrated microphone support');
      feats.push('Portable design with dependable battery life');
    }
    return feats;
  }

  // Power Banks / Chargers (strict whole-word checks, never "update")
  if (/\b(?:power\s*bank|fast\s*charger|wireless\s*charger|charging\s*station|battery\s*pack)\b/i.test(combined)) {
    if (isKa) {
      feats.push('სწრაფი და სტაბილური დამუხტვა ყოველდღიური მოწყობილობებისთვის');
      feats.push('ჩაშენებული დაცვა გადახურებისა და გადატვირთვისგან');
      feats.push('კომპაქტური კორპუსი მოგზაურობისა და ჩანთისთვის');
      feats.push('თავსებადია თანამედროვე სმარტფონებთან და აქსესუარებთან');
    } else {
      feats.push('Efficient fast charging output for compatible devices');
      feats.push('Built-in safeguards against overcharging & overheating');
      feats.push('Compact travel-ready form factor');
      feats.push('Broad compatibility with modern USB-powered electronics');
    }
    return feats;
  }

  // 3. Minimal non-fabricating fallback derived strictly from product title (never claim unverified certifications/materials)
  const cleanTitle = title.replace(/\s+/g, ' ').trim();
  if (isKa) {
    return cleanTitle ? [cleanTitle] : [];
  }
  return cleanTitle ? [cleanTitle] : [];
}

/**
 * Returns either existing localized features or automatically generated 4 Key Features for any product.
 */
export function getProductFeatures(product: Product, lang: string = 'en'): string[] {
  const isKa = lang === 'ka';

  if (isKa) {
    // 1. Explicit Georgian features array
    const validKa = parseStringArray(product.features_ka);
    if (validKa.length > 0) {
      return validKa.slice(0, 4);
    }
    // 2. Generic features array if it contains Georgian text
    const validGeneric = parseStringArray(product.features);
    if (validGeneric.length > 0 && validGeneric.some(f => isGeorgianText(f))) {
      return validGeneric.slice(0, 4);
    }
    // 3. Fallback: auto-generate Georgian features
    return generateProductFeatures({
      title: product.titleKa || product.title_ka || product.title,
      description: product.descriptionKa || product.description_ka || product.description,
      category: product.category,
      price: product.price,
    }, 'ka');
  }

  // English (or other international languages)
  // 1. Explicit English features array
  const validEn = parseStringArray(product.features_en);
  if (validEn.length > 0) {
    return validEn.slice(0, 4);
  }
  // 2. Generic features array if it contains English text (no Georgian characters)
  const validGeneric = parseStringArray(product.features);
  if (validGeneric.length > 0 && !validGeneric.some(f => isGeorgianText(f))) {
    return validGeneric.slice(0, 4);
  }
  // 3. Fallback: auto-generate English features
  return generateProductFeatures({
    title: product.title_en || product.title,
    description: product.description_en || product.description,
    category: product.category,
    price: product.price,
  }, 'en');
}
