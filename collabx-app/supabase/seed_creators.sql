-- Seed 50 creator profiles for development/demo
-- Safe to run multiple times (ON CONFLICT DO NOTHING)

INSERT INTO public.profiles (id, display_name, bio, location, city, base_rate, user_type, travel_willing, avatar_url) VALUES
  (gen_random_uuid(), 'Maya Chen',         'Lifestyle & fashion creator based in LA. Partnering with brands that align with my aesthetic.',                               'Los Angeles, CA',  'LA',      850,  'verified_creator', true,  'https://i.pravatar.cc/300?img=1'),
  (gen_random_uuid(), 'Jordan Rivers',     'NYC street photographer and visual storyteller. I capture moments that matter.',                                               'New York, NY',     'NYC',     600,  'creator',          false, 'https://i.pravatar.cc/300?img=2'),
  (gen_random_uuid(), 'Aaliyah Moss',      'Miami-based fitness & wellness creator. Let''s build something healthy together.',                                            'Miami, FL',        'Miami',   1200, 'verified_creator', true,  'https://i.pravatar.cc/300?img=3'),
  (gen_random_uuid(), 'Marcus Webb',       'Atlanta hip-hop culture and lifestyle. Music, fashion, food — I do it all.',                                                  'Atlanta, GA',      'Atlanta', 750,  'creator',          true,  'https://i.pravatar.cc/300?img=4'),
  (gen_random_uuid(), 'Sofia Navarro',     'Vegas entertainment creator. From shows to nightlife, I bring the party to your brand.',                                      'Las Vegas, NV',    'Vegas',   950,  'verified_creator', false, 'https://i.pravatar.cc/300?img=5'),
  (gen_random_uuid(), 'Derek Thompson',    'Chicago food & culture explorer. Eating my way through every neighborhood.',                                                  'Chicago, IL',      'Chicago', 500,  'creator',          false, 'https://i.pravatar.cc/300?img=6'),
  (gen_random_uuid(), 'Priya Sharma',      'Austin tech and creative lifestyle. Building products and documenting the journey.',                                          'Austin, TX',       'Austin',  1800, 'verified_creator', true,  'https://i.pravatar.cc/300?img=7'),
  (gen_random_uuid(), 'Caleb Ortiz',       'LA skate culture and streetwear. Authentic content for brands that keep it real.',                                            'Los Angeles, CA',  'LA',      400,  'creator',          true,  'https://i.pravatar.cc/300?img=8'),
  (gen_random_uuid(), 'Zoe Williams',      'NYC beauty and skincare enthusiast. Honest reviews, real results.',                                                           'New York, NY',     'NYC',     1500, 'verified_creator', false, 'https://i.pravatar.cc/300?img=9'),
  (gen_random_uuid(), 'Elijah Grant',      'Miami beach lifestyle and watersports. Sun, sea, and serious content.',                                                       'Miami, FL',        'Miami',   700,  'creator',          true,  'https://i.pravatar.cc/300?img=10'),
  (gen_random_uuid(), 'Naomi Jackson',     'Atlanta beauty and natural hair creator. Celebrating melanin and self-love.',                                                 'Atlanta, GA',      'Atlanta', 900,  'verified_creator', false, 'https://i.pravatar.cc/300?img=11'),
  (gen_random_uuid(), 'Tyler Brooks',      'Vegas luxury lifestyle and travel. Documenting experiences money can buy.',                                                   'Las Vegas, NV',    'Vegas',   2000, 'creator',          true,  'https://i.pravatar.cc/300?img=12'),
  (gen_random_uuid(), 'Isabelle Dubois',   'Chicago arts and design. Turning everyday spaces into editorial moments.',                                                    'Chicago, IL',      'Chicago', 650,  'verified_creator', false, 'https://i.pravatar.cc/300?img=13'),
  (gen_random_uuid(), 'Ryan Martinez',     'Austin music scene and creative direction. Sound, vision, and vibes.',                                                        'Austin, TX',       'Austin',  550,  'creator',          true,  'https://i.pravatar.cc/300?img=14'),
  (gen_random_uuid(), 'Keisha Davis',      'LA hair and beauty content creator. Glam looks for every occasion and budget.',                                              'Los Angeles, CA',  'LA',      1100, 'verified_creator', false, 'https://i.pravatar.cc/300?img=15'),
  (gen_random_uuid(), 'Finn O''Sullivan',  'NYC architecture and urban photography. The city is my studio.',                                                              'New York, NY',     'NYC',     800,  'creator',          false, 'https://i.pravatar.cc/300?img=16'),
  (gen_random_uuid(), 'Carmen Reyes',      'Miami fashion and editorial. Curating looks that make an impact.',                                                            'Miami, FL',        'Miami',   1600, 'verified_creator', true,  'https://i.pravatar.cc/300?img=17'),
  (gen_random_uuid(), 'Darius Knight',     'Atlanta sneaker culture and streetwear reviews. Certified sneakerhead.',                                                     'Atlanta, GA',      'Atlanta', 450,  'creator',          false, 'https://i.pravatar.cc/300?img=18'),
  (gen_random_uuid(), 'Luna Park',         'Vegas nightlife and event coverage. I make every night look legendary.',                                                      'Las Vegas, NV',    'Vegas',   1350, 'verified_creator', true,  'https://i.pravatar.cc/300?img=19'),
  (gen_random_uuid(), 'James Kowalski',    'Chicago sports and fitness content. Training hard, living harder.',                                                           'Chicago, IL',      'Chicago', 600,  'creator',          true,  'https://i.pravatar.cc/300?img=20'),
  (gen_random_uuid(), 'Aria Patel',        'Austin wellness and mindfulness creator. Helping brands connect with conscious consumers.',                                   'Austin, TX',       'Austin',  1000, 'verified_creator', false, 'https://i.pravatar.cc/300?img=21'),
  (gen_random_uuid(), 'Xavier Lee',        'LA gaming and tech reviews. First-look content for the latest drops.',                                                       'Los Angeles, CA',  'LA',      350,  'creator',          false, 'https://i.pravatar.cc/300?img=22'),
  (gen_random_uuid(), 'Bianca Torres',     'NYC travel and luxury lifestyle. Always on the go, always on brand.',                                                         'New York, NY',     'NYC',     1700, 'verified_creator', true,  'https://i.pravatar.cc/300?img=23'),
  (gen_random_uuid(), 'Isaiah Carter',     'Miami car and motorsports content. Rev it up with premium visuals.',                                                          'Miami, FL',        'Miami',   850,  'creator',          true,  'https://i.pravatar.cc/300?img=24'),
  (gen_random_uuid(), 'Tasha Brown',       'Atlanta food influencer and restaurant critic. Taste-testing so you don''t have to.',                                        'Atlanta, GA',      'Atlanta', 500,  'verified_creator', false, 'https://i.pravatar.cc/300?img=25'),
  (gen_random_uuid(), 'Nicolas Blanc',     'Vegas poker and casino lifestyle creator. High stakes, high style.',                                                          'Las Vegas, NV',    'Vegas',   1250, 'creator',          false, 'https://i.pravatar.cc/300?img=26'),
  (gen_random_uuid(), 'Mia Hernandez',     'Chicago fashion week coverage and style. From the runway to the street.',                                                     'Chicago, IL',      'Chicago', 900,  'verified_creator', true,  'https://i.pravatar.cc/300?img=27'),
  (gen_random_uuid(), 'Caden Wright',      'Austin outdoor adventure and hiking. Exploring the Hill Country one trail at a time.',                                        'Austin, TX',       'Austin',  400,  'creator',          true,  'https://i.pravatar.cc/300?img=28'),
  (gen_random_uuid(), 'Jade Robinson',     'LA wellness and plant-based lifestyle. Clean living, clean content.',                                                         'Los Angeles, CA',  'LA',      1400, 'verified_creator', false, 'https://i.pravatar.cc/300?img=29'),
  (gen_random_uuid(), 'Malik Stevens',     'NYC barbershop culture and men''s grooming. Sharp cuts, sharper content.',                                                   'New York, NY',     'NYC',     650,  'creator',          false, 'https://i.pravatar.cc/300?img=30'),
  (gen_random_uuid(), 'Elena Russo',       'Miami luxury real estate and lifestyle. Showcasing the dream.',                                                               'Miami, FL',        'Miami',   1900, 'verified_creator', true,  'https://i.pravatar.cc/300?img=31'),
  (gen_random_uuid(), 'Andre Williams',    'Atlanta gospel and inspirational content. Uplifting brands with a message.',                                                  'Atlanta, GA',      'Atlanta', 550,  'creator',          false, 'https://i.pravatar.cc/300?img=32'),
  (gen_random_uuid(), 'Stella Kim',        'Vegas magic and entertainment creator. Making your brand disappear into the spotlight.',                                       'Las Vegas, NV',    'Vegas',   700,  'verified_creator', true,  'https://i.pravatar.cc/300?img=33'),
  (gen_random_uuid(), 'Oscar Nguyen',      'Chicago deep dish and craft beer culture. Proudly midwestern.',                                                               'Chicago, IL',      'Chicago', 450,  'creator',          false, 'https://i.pravatar.cc/300?img=34'),
  (gen_random_uuid(), 'Valentina Cruz',    'Austin film and photography. Telling brand stories through a cinematic lens.',                                                'Austin, TX',       'Austin',  1100, 'verified_creator', true,  'https://i.pravatar.cc/300?img=35'),
  (gen_random_uuid(), 'Chase Morgan',      'LA surf and coastal lifestyle creator. Riding waves and delivering content.',                                                 'Los Angeles, CA',  'LA',      750,  'creator',          true,  'https://i.pravatar.cc/300?img=36'),
  (gen_random_uuid(), 'Amara Okafor',      'NYC Afrobeats and diaspora culture. Bridging continents through creative content.',                                           'New York, NY',     'NYC',     1300, 'verified_creator', false, 'https://i.pravatar.cc/300?img=37'),
  (gen_random_uuid(), 'Leo Sanchez',       'Miami salsa and Latin culture creator. Bringing the heat to your campaigns.',                                                 'Miami, FL',        'Miami',   600,  'creator',          true,  'https://i.pravatar.cc/300?img=38'),
  (gen_random_uuid(), 'Simone Adkins',     'Atlanta parenting and family lifestyle. Real stories, real families.',                                                        'Atlanta, GA',      'Atlanta', 800,  'verified_creator', false, 'https://i.pravatar.cc/300?img=39'),
  (gen_random_uuid(), 'Blake Jensen',      'Vegas comedy and entertainment. Making your brand the punchline of success.',                                                 'Las Vegas, NV',    'Vegas',   550,  'creator',          false, 'https://i.pravatar.cc/300?img=40'),
  (gen_random_uuid(), 'Fatima Al-Hassan',  'Chicago hijabi fashion and modest style. Representation matters in every campaign.',                                          'Chicago, IL',      'Chicago', 1000, 'verified_creator', true,  'https://i.pravatar.cc/300?img=41'),
  (gen_random_uuid(), 'Nate Cooper',       'Austin BBQ and craft food culture. Smoke rings and serious content strategy.',                                                'Austin, TX',       'Austin',  350,  'creator',          false, 'https://i.pravatar.cc/300?img=42'),
  (gen_random_uuid(), 'Destiny Hughes',    'LA music and entertainment industry creator. Behind the scenes with the stars.',                                              'Los Angeles, CA',  'LA',      1600, 'verified_creator', true,  'https://i.pravatar.cc/300?img=43'),
  (gen_random_uuid(), 'Evan Chu',          'NYC fintech and crypto lifestyle. Money moves and digital culture.',                                                          'New York, NY',     'NYC',     900,  'creator',          false, 'https://i.pravatar.cc/300?img=44'),
  (gen_random_uuid(), 'Roxanne Petit',     'Miami art and gallery scene. Curating culture for forward-thinking brands.',                                                  'Miami, FL',        'Miami',   1050, 'verified_creator', false, 'https://i.pravatar.cc/300?img=45'),
  (gen_random_uuid(), 'Terrell Washington','Atlanta HBCU and college culture. Reaching the next generation.',                                                            'Atlanta, GA',      'Atlanta', 650,  'creator',          true,  'https://i.pravatar.cc/300?img=46'),
  (gen_random_uuid(), 'Cassidy Monroe',    'Vegas bridal and event creator. Making dream days look even better on camera.',                                               'Las Vegas, NV',    'Vegas',   1450, 'verified_creator', false, 'https://i.pravatar.cc/300?img=47'),
  (gen_random_uuid(), 'Hugo Delacroix',    'Chicago jazz and arts scene. Timeless content for timeless brands.',                                                          'Chicago, IL',      'Chicago', 750,  'creator',          true,  'https://i.pravatar.cc/300?img=48'),
  (gen_random_uuid(), 'Serena Volta',      'Austin yoga and spiritual wellness. Connecting brands with mindful audiences.',                                               'Austin, TX',       'Austin',  950,  'verified_creator', false, 'https://i.pravatar.cc/300?img=49'),
  (gen_random_uuid(), 'Damien Cross',      'LA action sports and extreme lifestyle. Pushing limits, setting standards.',                                                  'Los Angeles, CA',  'LA',      1200, 'creator',          true,  'https://i.pravatar.cc/300?img=50')
ON CONFLICT DO NOTHING;


-- Matching creator_listings rows
-- We use a subquery to join on display_name since ids were generated above
INSERT INTO public.creator_listings (profile_id, visible, accept_bookings, categories)
SELECT
  p.id,
  true,
  (row_number() OVER (ORDER BY p.display_name) % 2 = 0),
  CASE (row_number() OVER (ORDER BY p.display_name) % 7)
    WHEN 0 THEN ARRAY['fashion', 'lifestyle']
    WHEN 1 THEN ARRAY['fitness', 'wellness', 'health']
    WHEN 2 THEN ARRAY['food', 'travel', 'culture']
    WHEN 3 THEN ARRAY['beauty', 'skincare', 'haircare']
    WHEN 4 THEN ARRAY['music', 'entertainment', 'nightlife']
    WHEN 5 THEN ARRAY['tech', 'gaming', 'finance']
    ELSE      ARRAY['sports', 'outdoors', 'adventure']
  END
FROM public.profiles p
WHERE p.display_name IN (
  'Maya Chen','Jordan Rivers','Aaliyah Moss','Marcus Webb','Sofia Navarro',
  'Derek Thompson','Priya Sharma','Caleb Ortiz','Zoe Williams','Elijah Grant',
  'Naomi Jackson','Tyler Brooks','Isabelle Dubois','Ryan Martinez','Keisha Davis',
  'Finn O''Sullivan','Carmen Reyes','Darius Knight','Luna Park','James Kowalski',
  'Aria Patel','Xavier Lee','Bianca Torres','Isaiah Carter','Tasha Brown',
  'Nicolas Blanc','Mia Hernandez','Caden Wright','Jade Robinson','Malik Stevens',
  'Elena Russo','Andre Williams','Stella Kim','Oscar Nguyen','Valentina Cruz',
  'Chase Morgan','Amara Okafor','Leo Sanchez','Simone Adkins','Blake Jensen',
  'Fatima Al-Hassan','Nate Cooper','Destiny Hughes','Evan Chu','Roxanne Petit',
  'Terrell Washington','Cassidy Monroe','Hugo Delacroix','Serena Volta','Damien Cross'
)
ON CONFLICT DO NOTHING;


-- ── Profiles 51–100 (avatar img 51-70 then cycling 1-30) ──────────────────────
INSERT INTO public.profiles (id, display_name, bio, location, city, base_rate, user_type, travel_willing, avatar_url) VALUES
  (gen_random_uuid(), 'Reina Flores',       'LA Latina beauty and empowerment creator. Amplifying underrepresented voices in every campaign.',                              'Los Angeles, CA',  'LA',      1100, 'verified_creator', true,  'https://i.pravatar.cc/300?img=51'),
  (gen_random_uuid(), 'Marcus Osei',         'NYC Afro-fashion and diaspora lifestyle. Where heritage meets haute couture.',                                                 'New York, NY',     'NYC',     750,  'creator',          false, 'https://i.pravatar.cc/300?img=52'),
  (gen_random_uuid(), 'Paloma Vega',         'Miami wellness and meditation creator. Helping brands tap into the mindful economy.',                                          'Miami, FL',        'Miami',   900,  'verified_creator', true,  'https://i.pravatar.cc/300?img=53'),
  (gen_random_uuid(), 'Devon Barker',        'Atlanta sneaker resale and streetwear investment. Turning culture into capital.',                                              'Atlanta, GA',      'Atlanta', 650,  'creator',          false, 'https://i.pravatar.cc/300?img=54'),
  (gen_random_uuid(), 'Lana Voss',           'Vegas DJ and electronic music culture. From the booth to your brand.',                                                         'Las Vegas, NV',    'Vegas',   1400, 'verified_creator', true,  'https://i.pravatar.cc/300?img=55'),
  (gen_random_uuid(), 'Kofi Mensah',         'Chicago West African food and culture creator. Rich flavors, richer stories.',                                                 'Chicago, IL',      'Chicago', 500,  'creator',          false, 'https://i.pravatar.cc/300?img=56'),
  (gen_random_uuid(), 'Haley Burnett',       'Austin sustainable living and zero-waste lifestyle. Eco brands, authentic reach.',                                             'Austin, TX',       'Austin',  850,  'verified_creator', true,  'https://i.pravatar.cc/300?img=57'),
  (gen_random_uuid(), 'Jaxon Cole',          'LA cinematographer and brand film director. Turning your vision into viral content.',                                          'Los Angeles, CA',  'LA',      1950, 'creator',          true,  'https://i.pravatar.cc/300?img=58'),
  (gen_random_uuid(), 'Yuki Tanaka',         'NYC anime and Japanese pop culture creator. Bridging fandoms and mainstream brands.',                                          'New York, NY',     'NYC',     600,  'verified_creator', false, 'https://i.pravatar.cc/300?img=59'),
  (gen_random_uuid(), 'Orlando Reyes',       'Miami poolside luxury and hospitality content. Every day feels like a resort.',                                                'Miami, FL',        'Miami',   1200, 'creator',          true,  'https://i.pravatar.cc/300?img=60'),
  (gen_random_uuid(), 'Imani Foster',        'Atlanta comedy skit creator. Humor-driven campaigns that actually convert.',                                                   'Atlanta, GA',      'Atlanta', 700,  'verified_creator', false, 'https://i.pravatar.cc/300?img=61'),
  (gen_random_uuid(), 'Quinn Sharpe',        'Vegas poker strategy and gaming content. High-stakes audiences, premium placement.',                                           'Las Vegas, NV',    'Vegas',   800,  'creator',          true,  'https://i.pravatar.cc/300?img=62'),
  (gen_random_uuid(), 'Nadia Volkov',        'Chicago ballet and performing arts creator. Elevating brands with grace and precision.',                                       'Chicago, IL',      'Chicago', 1050, 'verified_creator', false, 'https://i.pravatar.cc/300?img=63'),
  (gen_random_uuid(), 'Brendan Walsh',       'Austin craft brewery and beer culture. Cheers to authentic storytelling.',                                                     'Austin, TX',       'Austin',  450,  'creator',          true,  'https://i.pravatar.cc/300?img=64'),
  (gen_random_uuid(), 'Sasha Monroe',        'LA vintage fashion and thrift culture. Sustainable style with serious influence.',                                             'Los Angeles, CA',  'LA',      550,  'verified_creator', false, 'https://i.pravatar.cc/300?img=65'),
  (gen_random_uuid(), 'Trevor Banks',        'NYC Wall Street and personal finance creator. Making money talk actually interesting.',                                        'New York, NY',     'NYC',     1600, 'creator',          false, 'https://i.pravatar.cc/300?img=66'),
  (gen_random_uuid(), 'Camila Moreno',       'Miami quinceañera and Latin event creator. Celebrating culture in every frame.',                                              'Miami, FL',        'Miami',   750,  'verified_creator', true,  'https://i.pravatar.cc/300?img=67'),
  (gen_random_uuid(), 'Elton Pierce',        'Atlanta spoken word and poetry creator. Words that move people and brands forward.',                                           'Atlanta, GA',      'Atlanta', 400,  'creator',          false, 'https://i.pravatar.cc/300?img=68'),
  (gen_random_uuid(), 'Vivienne Hart',       'Vegas fashion shows and red carpet coverage. Glamour is my content strategy.',                                                 'Las Vegas, NV',    'Vegas',   1750, 'verified_creator', true,  'https://i.pravatar.cc/300?img=69'),
  (gen_random_uuid(), 'Tobias Klein',        'Chicago architecture and industrial design creator. Beauty in the built environment.',                                         'Chicago, IL',      'Chicago', 900,  'creator',          false, 'https://i.pravatar.cc/300?img=70'),
  (gen_random_uuid(), 'Miriam Santos',       'Austin Tejano music and border culture. Honoring roots, reaching new audiences.',                                             'Austin, TX',       'Austin',  600,  'verified_creator', true,  'https://i.pravatar.cc/300?img=1'),
  (gen_random_uuid(), 'Dorian Gray Jr.',     'LA celebrity adjacent lifestyle and red carpet access. The velvet rope, unlocked.',                                            'Los Angeles, CA',  'LA',      1850, 'creator',          true,  'https://i.pravatar.cc/300?img=2'),
  (gen_random_uuid(), 'Alicia Fontaine',     'NYC plus-size fashion and body positivity. Inclusive content for progressive brands.',                                        'New York, NY',     'NYC',     950,  'verified_creator', false, 'https://i.pravatar.cc/300?img=3'),
  (gen_random_uuid(), 'Nico Ferrara',        'Miami superyacht and boating lifestyle. Luxury on the water, delivered on screen.',                                            'Miami, FL',        'Miami',   2000, 'creator',          true,  'https://i.pravatar.cc/300?img=4'),
  (gen_random_uuid(), 'Jasmine Okafor',      'Atlanta college football and tailgate culture. Gameday energy, every day.',                                                   'Atlanta, GA',      'Atlanta', 550,  'verified_creator', false, 'https://i.pravatar.cc/300?img=5'),
  (gen_random_uuid(), 'Rhett Lawson',        'Vegas stand-up comedy and club circuit. Making your brand the crowd favorite.',                                                'Las Vegas, NV',    'Vegas',   650,  'creator',          false, 'https://i.pravatar.cc/300?img=6'),
  (gen_random_uuid(), 'Ingrid Park',         'Chicago K-beauty and Korean culture creator. Bridging East and West through beauty.',                                         'Chicago, IL',      'Chicago', 1100, 'verified_creator', true,  'https://i.pravatar.cc/300?img=7'),
  (gen_random_uuid(), 'Fletcher Gaines',     'Austin VC and startup culture documentarian. Capturing the hustle behind the headlines.',                                     'Austin, TX',       'Austin',  1300, 'creator',          false, 'https://i.pravatar.cc/300?img=8'),
  (gen_random_uuid(), 'Adriana Rios',        'LA quinoa-to-red-carpet wellness creator. Holistic health for premium audiences.',                                            'Los Angeles, CA',  'LA',      1000, 'verified_creator', true,  'https://i.pravatar.cc/300?img=9'),
  (gen_random_uuid(), 'Emmett Foster',       'NYC spoken jazz and neo-soul creator. Soulful content for brands with depth.',                                                 'New York, NY',     'NYC',     700,  'creator',          false, 'https://i.pravatar.cc/300?img=10'),
  (gen_random_uuid(), 'Selena Vidal',        'Miami roller skating and retro lifestyle creator. Nostalgic vibes, modern reach.',                                            'Miami, FL',        'Miami',   500,  'verified_creator', true,  'https://i.pravatar.cc/300?img=11'),
  (gen_random_uuid(), 'Kwame Asante',        'Atlanta tech entrepreneurship and Black founders spotlight. Building the next chapter.',                                       'Atlanta, GA',      'Atlanta', 1200, 'creator',          false, 'https://i.pravatar.cc/300?img=12'),
  (gen_random_uuid(), 'Tiffany Lux',         'Vegas boudoir and confidence photography. Empowering brands that celebrate self-love.',                                       'Las Vegas, NV',    'Vegas',   850,  'verified_creator', true,  'https://i.pravatar.cc/300?img=13'),
  (gen_random_uuid(), 'Paxton Reid',         'Chicago blues and roots music creator. Authentic culture for brands with soul.',                                               'Chicago, IL',      'Chicago', 600,  'creator',          false, 'https://i.pravatar.cc/300?img=14'),
  (gen_random_uuid(), 'Linh Nguyen',         'Austin Vietnamese-American food and culture creator. Pho real authenticity.',                                                  'Austin, TX',       'Austin',  400,  'verified_creator', true,  'https://i.pravatar.cc/300?img=15'),
  (gen_random_uuid(), 'Jonah Steele',        'LA rock climbing and outdoor fitness creator. Peak performance, peak content.',                                                'Los Angeles, CA',  'LA',      750,  'creator',          true,  'https://i.pravatar.cc/300?img=16'),
  (gen_random_uuid(), 'Camille Dupont',      'NYC haute couture and luxury fashion editor. Dressing brands for the front row.',                                             'New York, NY',     'NYC',     1700, 'verified_creator', false, 'https://i.pravatar.cc/300?img=17'),
  (gen_random_uuid(), 'Mateo Ibarra',        'Miami Cuban culture and heritage creator. Old Havana energy in every post.',                                                   'Miami, FL',        'Miami',   650,  'creator',          false, 'https://i.pravatar.cc/300?img=18'),
  (gen_random_uuid(), 'Portia James',        'Atlanta wedding and bridal creator. Making forever look stunning on social.',                                                  'Atlanta, GA',      'Atlanta', 950,  'verified_creator', true,  'https://i.pravatar.cc/300?img=19'),
  (gen_random_uuid(), 'Bryce Holloway',      'Vegas extreme sports and adrenaline creator. For brands that go full throttle.',                                              'Las Vegas, NV',    'Vegas',   1100, 'creator',          true,  'https://i.pravatar.cc/300?img=20'),
  (gen_random_uuid(), 'Sage Whitfield',      'Chicago sustainable fashion and slow style. Conscious content with real influence.',                                           'Chicago, IL',      'Chicago', 800,  'verified_creator', false, 'https://i.pravatar.cc/300?img=21'),
  (gen_random_uuid(), 'Ramón Castillo',      'Austin lowrider and Chicano culture creator. Cruising your brand into new communities.',                                      'Austin, TX',       'Austin',  500,  'creator',          true,  'https://i.pravatar.cc/300?img=22'),
  (gen_random_uuid(), 'Petra Lundqvist',     'LA Scandinavian design and minimalist lifestyle. Less is always more — and always on brand.',                                  'Los Angeles, CA',  'LA',      1350, 'verified_creator', false, 'https://i.pravatar.cc/300?img=23'),
  (gen_random_uuid(), 'Sterling Nash',       'NYC men''s luxury fashion and watch culture. Time is money, spend it wisely.',                                                 'New York, NY',     'NYC',     1500, 'creator',          false, 'https://i.pravatar.cc/300?img=24'),
  (gen_random_uuid(), 'Lucia Ferreira',      'Miami carnival and Afro-Brazilian culture creator. Vibrant content that stands out.',                                         'Miami, FL',        'Miami',   700,  'verified_creator', true,  'https://i.pravatar.cc/300?img=25'),
  (gen_random_uuid(), 'Kendall Briggs',      'Atlanta real estate and home design creator. Turning houses into aspirational content.',                                       'Atlanta, GA',      'Atlanta', 1000, 'creator',          false, 'https://i.pravatar.cc/300?img=26'),
  (gen_random_uuid(), 'Sabrina Waves',       'Vegas pool party and summer lifestyle creator. Perpetual summer, perpetual content.',                                         'Las Vegas, NV',    'Vegas',   900,  'verified_creator', true,  'https://i.pravatar.cc/300?img=27'),
  (gen_random_uuid(), 'Ezra Bloom',          'Chicago plant and urban gardening creator. Growing communities for forward-thinking brands.',                                  'Chicago, IL',      'Chicago', 450,  'creator',          false, 'https://i.pravatar.cc/300?img=28'),
  (gen_random_uuid(), 'Fiona Callahan',      'Austin book club and literary lifestyle creator. Reading between the lines of your brand strategy.',                          'Austin, TX',       'Austin',  600,  'verified_creator', true,  'https://i.pravatar.cc/300?img=29'),
  (gen_random_uuid(), 'Reggie Cannon',       'LA gospel choir and faith-based content creator. Reaching communities of meaning and purpose.',                               'Los Angeles, CA',  'LA',      800,  'creator',          true,  'https://i.pravatar.cc/300?img=30')
ON CONFLICT DO NOTHING;


-- Matching creator_listings for profiles 51–100
INSERT INTO public.creator_listings (profile_id, visible, accept_bookings, categories)
SELECT
  p.id,
  true,
  (row_number() OVER (ORDER BY p.display_name) % 2 = 1),
  CASE (row_number() OVER (ORDER BY p.display_name) % 7)
    WHEN 0 THEN ARRAY['fashion', 'lifestyle']
    WHEN 1 THEN ARRAY['fitness', 'wellness', 'health']
    WHEN 2 THEN ARRAY['food', 'travel', 'culture']
    WHEN 3 THEN ARRAY['beauty', 'skincare', 'haircare']
    WHEN 4 THEN ARRAY['music', 'entertainment', 'nightlife']
    WHEN 5 THEN ARRAY['tech', 'gaming', 'finance']
    ELSE      ARRAY['sports', 'outdoors', 'adventure']
  END
FROM public.profiles p
WHERE p.display_name IN (
  'Reina Flores','Marcus Osei','Paloma Vega','Devon Barker','Lana Voss',
  'Kofi Mensah','Haley Burnett','Jaxon Cole','Yuki Tanaka','Orlando Reyes',
  'Imani Foster','Quinn Sharpe','Nadia Volkov','Brendan Walsh','Sasha Monroe',
  'Trevor Banks','Camila Moreno','Elton Pierce','Vivienne Hart','Tobias Klein',
  'Miriam Santos','Dorian Gray Jr.','Alicia Fontaine','Nico Ferrara','Jasmine Okafor',
  'Rhett Lawson','Ingrid Park','Fletcher Gaines','Adriana Rios','Emmett Foster',
  'Selena Vidal','Kwame Asante','Tiffany Lux','Paxton Reid','Linh Nguyen',
  'Jonah Steele','Camille Dupont','Mateo Ibarra','Portia James','Bryce Holloway',
  'Sage Whitfield','Ramón Castillo','Petra Lundqvist','Sterling Nash','Lucia Ferreira',
  'Kendall Briggs','Sabrina Waves','Ezra Bloom','Fiona Callahan','Reggie Cannon'
)
ON CONFLICT DO NOTHING;
