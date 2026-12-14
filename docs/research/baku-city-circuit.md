# Açıq data Bakı pistinin skeletini verir, detallarını yox

Bakı Şəhər Halqasını piksel/voksel oyun xəritəsi kimi qurmaq üçün kifayət qədər açıq data var: hazır MIT lisenziyalı GeoJSON xətti (`az-2016.geojson`), pulsuz Copernicus DEM, OSM küçə və bina datası, landmarkların əsas ölçüləri və Bulvarın rəsmi bitki kataloqu. Pistin ümumi parametrləri dəqiq məlumdur: **6.003 km, 20 döngə, saat əqrəbinin əksinə, 26.8 m hündürlük fərqi, ən dar yer 7.6 m** (T8/T9). Problem detallardadır. **T5-T7, T9-T14 və T17-T20 döngələrinin istiqaməti mənbələr arasında ziddiyyətlidir**, hər döngənin hansı küçədə olduğu heç bir rəsmi mənbədə yazılmayıb, en yalnız bir nöqtədə rəsmi verilib, döngə üzrə hündürlük cədvəli yoxdur. Government House, Filarmoniya, Xalça Muzeyi kimi binaların hündürlüyü və ölçüləri mənbəli deyil. Praktik nəticə: bacinger xəttini baza kimi götürüb OSM küçələrinə və FIA xəritəsinə görə yenidən çəkmək, relyefi DEM-dən alıb iki məlum nöqtəyə (-24 m dəniz kənarı, T13 zirvə) bağlamaq, landmarkları isə TV kadrlarında görünmə sırasına görə modelləmək lazımdır.

**İşarələr:** **[M]** mənbəli fakt (link verilib). **[N]** nəticə, hesablama və ya fərziyyə, yoxlanmalıdır.

## Pist həndəsəsi: üç hissə, 20 döngə, yarısının istiqaməti şübhəli

### Ümumi parametrlər

| Parametr | Dəyər | Növ | Mənbə |
|---|---|---|---|
| Uzunluq | 6.003 km (mərkəz xətti) | M | [FIA 2025 xəritə](https://www.fia.com/system/files/decision-document/2025_baku_event_-_circuit_map_-_baku_2025.pdf) |
| Döngə sayı, istiqamət | 20, saat əqrəbinin əksinə | M | [Wikipedia](https://en.wikipedia.org/wiki/Baku_City_Circuit) |
| Dizayner | Hermann Tilke | M | [Wikipedia](https://en.wikipedia.org/wiki/Baku_City_Circuit) |
| Dövrə sayı | 51, 306.049 km | M | [F1 circuit guide](https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-baku-city-circuit.320UGBNQu2ALdgAtax1gRn) |
| Layout dəyişikliyi | 2016-dan bəri tapılmadı | N | qeydlərdə heç bir mənbə dəyişiklik göstərmir |

**Marşrut [M]:** start Azadlıq meydanının yanında, Government House ətrafında dövrə, Şirvanşahlar sarayı və Qız qalasına doğru qərbə ~1 km düz, 7.6 m enində dar yoxuş hissə, İçərişəhərin ətrafı, sonra Neftçilər prospekti boyunca 2.2 km geri start xəttinə ([Wikipedia](https://en.wikipedia.org/wiki/Baku_City_Circuit)). Pist üç hissədən ibarətdir: baryer və hasarla əhatələnmiş 90° döngələr, köhnə şəhərdən qalaya doğru yoxuş, sonra dəniz kənarı ([Pirelli](https://www.pirelli.com/global/en-ww/race/formula-1-baku-378kph)). Honda-ya görə köhnə şəhər hissəsi T7-dən T11-ə qədərdir, T14-dən sonra pist enişə keçir ([Honda 2026](https://global.honda/en/F1/race/2026/Azerbaijan/preview/)).

### Döngələr

Sürət və ötürmə dəyərləri F1 video oyun bələdçilərindəndir, real data yalnız T3 üçün var (Brembo).

| Döngə | İstiqamət | Etibar | Oyun üçün vacib qeyd | Mənbə |
|---|---|---|---|---|
| T1 | Sol, 90° | Yüksək | Pole-dan əyləc nöqtəsinə 111 m (təqvimdə ən qısa). Sağda run-off, TecPro | [F1 2026](https://www.formula1.com/en/latest/article/need-to-know-the-most-important-facts-stats-and-trivia-ahead-of-the-2026-azerbaijan-grand-prix.3PkKCxoeboOkSc18pCB2z), [TrackTitan S1](https://www.tracktitan.io/post/baku-track-guide-sector-1-f1-2021) |
| T2 | Sol, 90° | Yüksək | Dar. Arxasınca düz xətt zonası (DRS T2-dən 54 m sonra) | [Motorsport Week](https://www.motorsportweek.com/2023/04/27/fia-shortens-main-baku-drs-zone-for-azerbaijan-gp/) |
| T3 | Sol, 90° | Yüksək | Ən güclü əyləc: 315 → 105 km/s, 106 m, 2.18 s, 4.8 g | [Brembo](https://www.conceptcarz.com/a50186/brembo-formula-1-azerbaijan.aspx) |
| T4 | Sağ, 90° | Yüksək | Girişdə solda divar, dik kerb | [TrackTitan S1](https://www.tracktitan.io/post/baku-track-guide-sector-1-f1-2021) |
| T5 | Sol və ya sağ | Ziddiyyət | TrackTitan/SimRacingSetup sol, F1DA sağ deyir. TecPro var | [TrackTitan S2](https://tracktitan.io/post/baku-track-guide-sector-2-f1-2021), [F1DA](https://f1da.beehiiv.com/p/azerbaijan-grand-prix-sector-breakdown-and-analysis) |
| T6 | Sağ və ya sol | Ziddiyyət | T5-in davamı, əlavə əyləc yoxdur | [SimRacingSetup](https://simracingsetup.com/f1-24/f1-24-baku-track-guide/) |
| T7 | Sol və ya sağ | Ziddiyyət | Ən yavaş döngə (oyunda 1-ci ötürmə). Ondan əvvəl solda divarda açılış | [Baku City Circuit](https://www.bakucitycircuit.com/news/97) |
| T8 | Sol | Yüksək | Qala hissəsinin girişi. T8/T9 kompleksi 7.6 m, ən dar yer | [F1 proqram 2025](https://raceprogramme.formula1.com/2025/azerbaijan/the-circuit) |
| T9-T10 | Slalom, yoxuş | Aşağı | Tək cərgə, iki tərəfdə divar. T8-T10 Qoşa Qala qapısı ətrafında | [RaceFans 2016](https://www.racefans.net/2016/06/03/first-onboard-lap-baku-city-circuit-revealed/) |
| T11 | Sol və ya sağ | Ziddiyyət | Təpədə, apeks görünmür, yoxuş giriş və çıxış | [TrackTitan S2](https://tracktitan.io/post/baku-track-guide-sector-2-f1-2021) |
| T12 | Sol (yalnız Honda) | Orta | Kompleksin ən yuxarısı | [Honda 2026](https://global.honda/en/F1/race/2026/Azerbaijan/preview/) |
| T13 | Yüngül sol | Orta | **Pistin ən hündür nöqtəsi.** Xaricdə SAFER baryer | [F1 elevation](https://www.formula1.com/en/latest/article/highs-and-lows-which-f1-track-has-the-most-elevation-changes-.7I9JEcBw3R2AqXbnJ6hyvc) |
| T14 | Yüngül sol və ya sağ | Ziddiyyət | Tam qaz, eniş başlayır | [F1DA](https://f1da.beehiiv.com/p/azerbaijan-grand-prix-sector-breakdown-and-analysis) |
| T15 | Sol, görünməz, eniş, off-camber | Yüksək | Böyük daxili kerb, tez-tez qəza yeri, TecPro | [F1 circuit guide](https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-baku-city-circuit.320UGBNQu2ALdgAtax1gRn) |
| T16 | Sol, 90° | Yüksək | Azneft meydanı, dəniz kənarına çıxış. Hündür çıxış kerbi | [Baku City Circuit Azneft](https://www.bakucitycircuit.com/grandstand/azneft) |
| T17 | Kink (sol, F1DA) | Aşağı | Tam qaz | [F1DA](https://f1da.beehiiv.com/p/azerbaijan-grand-prix-sector-breakdown-and-analysis) |
| T18 | Sweeper (sağ, F1DA) | Aşağı | Sağda divarda açılış | [Baku City Circuit](https://www.bakucitycircuit.com/news/97) |
| T19 | Sağ və ya sol | Ziddiyyət | Xaricdə divar, SAFER baryer | [SimRacingSetup](https://simracingsetup.com/f1-24/f1-24-baku-track-guide/) |
| T20 | Sağ və ya sol | Ziddiyyət | Motorsport Week "son sağ kink", F1DA "sürətli sol" | [Motorsport Week](https://www.motorsportweek.com/2023/04/27/fia-shortens-main-baku-drs-zone-for-azerbaijan-gp/) |

- **[N]** Saat əqrəbinin əksinə dövrə xalis +360° sol dönüş tələb edir. Altı etibarlı 90° sol (T1, T2, T3, T8, T15, T16) 540° verir, deməli F1DA-nın "8 sol, 12 sağ" sayı yalnız bir neçə kinkin sağ olduğu halda mümkündür. Bu hesab istiqamətləri müəyyən etmir, sadəcə yoxlama vasitəsidir.
- **[N]** T16-dan T1-ə qədər olan hissəni iki düz xətt və onları birləşdirən bir geniş sağ döngə kimi modelləmək olar ([Pirelli](https://www.pirelli.com/global/en-ww/race/racingspot/formula-1/f1-gp-everything-about-the-azerbaijan-grand-prix-53859) bu quruluşu təsvir edir).

### Həndəsədən çıxan nəticə (2026-12-14, `tools/geo/build_track.py`)

OSM küçə oxları üzrə marşrut qurulub, döngələr əyrilikdən tapılıb. Yuxarıdakı cədvəldəki ziddiyyətlər belə həll olunur **[N, OSM həndəsəsi]**:

| Döngə | İstiqamət, bucaq | Apeks (m, startdan) | Min. radius (m, ox xətti) | Yer |
|---|---|---|---|---|
| T1 | Sol 94° | 232 | 16 | OSM raceway birləşdiricisi |
| T2 | Sol 89° | 568 | 16 | OSM raceway birləşdiricisi |
| T3 | Sol 85° | 1432 | 20 | OSM raceway birləşdiricisi |
| T4 | Sağ 89° | 1660 | 21 | OSM raceway birləşdiricisi |
| T5 | Sol 76° | 1992 | 23 | Neftçilər/Z. Əliyeva keçidi |
| T6 | Sağ 71° | 2047 | 20 | Neftçilər/Z. Əliyeva keçidi |
| T7 | Sağ 110° | 2443 | 16 | OSM raceway birləşdiricisi |
| T8 | Sol 82° | 2635 | 14 | Əziz Əliyev küçəsi |
| T9 | Sağ 47° | 2655 | 18 | Əziz Əliyev küçəsi |
| T10 | Sol 42° | 2687 | 25 | Əziz Əliyev küçəsi |
| T11 | Sağ 76° | 2739 | 14 | Qala çıxışı (service yol) |
| T12 | Sol 92° | 2803 | 15 | Qala çıxışı (service yol) |
| T13 | Sol 42° | 3207 | 64 | İstiqlaliyyət küçəsi |
| T14 | Sol 21° | 3407 | 83 | İstiqlaliyyət küçəsi |
| T15 | Sol 64° | 3651 | 16 | İstiqlaliyyət küçəsi |
| T16 | Sol 89° | 4003 | 19 | OSM raceway birləşdiricisi |
| T17 | Sağ 20° | 4207 | 62 | Neftçilər prospekti |
| T18 | Sol 36° | 4435 | 82 | OSM raceway birləşdiricisi |
| T19 | Sağ 42° | 4603 | 58 | OSM raceway birləşdiricisi |
| T20 | Sağ 13° | 4951 | 169 | Neftçilər prospekti |

- Ardıcıllıq: `LLLRLRRLRLRLLLLLRLRR` (13 sol, 7 sağ). Sol mənfi sağ = 344°, qapalı dövrə üçün gözlənilən 360°-yə yaxındır (qalanı nömrəsiz yüngül əyilmələrdir). F1DA-nın "8 sol, 12 sağ" sayı həndəsə ilə uyğun gəlmir.
- Ox xəttinin uzunluğu 5962 m (rəsmi 6003 m, fərq -41 m, -0.68%). Start xətti OSM-də yoxdur, T1 apeksindən 230 m əvvələ qoyulub. T16 apeksindən T1 apeksinə 2191 m (rəsmi "2.2 km").
- "1 km qərbə düz xətt" T2-T3 arasıdır (Xaqani küçəsi, 864 m apeksdən apeksə).
- 7.6 m-lik ən dar yer OSM binaları ilə təsdiqlənir: T9-T10 arasında qala bürcü ilə qarşıdakı bina arasında boşluq 8.4 m-dir.
- Hündürlük profili: SRTM 1" formadan, -24 m (start düzü) və +2.8 m (T13) nöqtələrinə kalibrlənib, ən dik yer T15-T16 enişi (~8%).

**Pist zonasında rəsmi bağlanan küçələr [M]** (dövrə sırası ilə deyil): Neftçilər pr., Üzeyir Hacıbəyli, Puşkin, Bülbül pr., Xaqani, Nizami, İstiqlaliyyət, S. Vurğun, M. Lermontov, BMT-nin 50 illiyi, Azneft dairəsi, Salyan şosesi, Azərbaycan pr. ([APA](https://en.apa.az/social/baku-unveils-road-closures-and-traffic-arrangements-for-formula-1-524978), [Baku City Circuit](https://www.bakucitycircuit.com/news/from-15-september-road-closures-will-be-implemented-on-streets-within-the-baku-city-circuit)). Hansı döngənin hansı küçədə olduğu yazılmayıb.

## En və hündürlük: yalnız iki rəqəm rəsmidir

| Göstərici | Dəyər | Növ | Mənbə |
|---|---|---|---|
| Ən dar yer | 7.6 m, T8/T9 | M | [F1 proqram 2025](https://raceprogramme.formula1.com/2025/azerbaijan/the-circuit) |
| Qala hissəsi (T8-T12) | ~7.6 m | M (zəif) | [F1DA](https://f1da.beehiiv.com/p/azerbaijan-grand-prix-sector-breakdown-and-analysis) |
| Əsas düz xətt | "üç maşın yan-yana" sığır, rəqəm yoxdur | M | [F1 proqram 2025](https://raceprogramme.formula1.com/2025/azerbaijan/the-circuit) |
| Ümumi | Monakodan geniş | M | [Pirelli](https://www.pirelli.com/global/en-ww/race/formula-1-baku-378kph) |
| Digər hissələr | ~10-15 m | N | F1 küçə pistləri üçün tipik dəyər, Bakı üçün mənbə yoxdur |
| Hündürlük fərqi | 26.8 m | M | [F1 elevation](https://www.formula1.com/en/latest/article/highs-and-lows-which-f1-track-has-the-most-elevation-changes-.7I9JEcBw3R2AqXbnJ6hyvc) |
| Ən aşağı nöqtə | dəniz kənarı, ~-24 m | M | eyni mənbə |
| Ən yüksək nöqtə | T13 | M | eyni mənbə |
| T13 mütləq hündürlüyü | ~+2.8 m (-24 + 26.8) | N | hesablama |
| bacinger `altitude` | -25 m (start nöqtəsi üçün) | M | [az-2016.geojson](https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/az-2016.geojson) |
| Bakının hündürlüyü | -28 m | M | [Wikipedia: Baku](https://en.wikipedia.org/wiki/Baku) |
| Xəzərin səviyyəsi | -29 m-dən aşağı (tarixi minimum) | M | [Times of Central Asia](https://timesca.com/the-caspian-sea-hits-historic-low/) |

- **Yoxuş/eniş [M]:** T8 çıxışı yoxuş, T11 təpədə, T14-dən T15 apeksinə qədər artan eniş, T16-ya "intensiv eniş" ([TrackTitan S2](https://tracktitan.io/post/baku-track-guide-sector-2-f1-2021), [Azneft tribunası](https://www.bakucitycircuit.com/grandstand/azneft)).
- **[N] Oyun profili:** T16-T20, start, T1-T7 düz (dəniz səviyyəsinə nisbətən 0 m), T8-dən T12-yə qalxış, T13-də ~+27 m zirvə, T14-T15 enişi T16-ya qədər. Qalxışın T8 ilə T13 arasında necə paylandığı mənbəli deyil.
- **[N]** Xəzər suyunu Bulvar səviyyəsindən bir neçə metr aşağı, ~-29 m düz müstəvi kimi qoymaq olar.
- **Ziddiyyət:** Xəzərin son 4 ildə ~80 sm ([Times of Central Asia](https://timesca.com/the-caspian-sea-hits-historic-low/)) və ya 24 sm ([Report.az](https://report.az/en/infrastructure/caspian-sea-level-drops-24-cm-over-past-four-years)) enməsi. Oyun üçün əhəmiyyəti azdır.

## Düz xətlər, pit və zonalar

| Element | Data | Növ | Mənbə |
|---|---|---|---|
| Son düz xətt | ~2.2 km tam qaz, T19 çıxışından T1-ə | M | [F1 circuit guide](https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-baku-city-circuit.320UGBNQu2ALdgAtax1gRn) |
| Qərbə düz xətt | ~1 km, köhnə şəhərə doğru | M | [Wikipedia](https://en.wikipedia.org/wiki/Baku_City_Circuit) |
| Maksimal sürət | 378 km/s (Bottas, 2016) | M | [Pirelli](https://www.pirelli.com/global/en-ww/race/formula-1-baku-378kph) |
| Pit və paddok | Government House ətrafında | M | [RacingCircuits.info](https://racingcircuits.info/asia/azerbaijan/baku.html) |
| Pit binası | Absheron tribunasının qarşısında | M | [GPGT](https://www.grandprixgrandtours.com/?p=19305) |
| Pit girişi | əsas düz xəttin yanında, ~350 km/s-də | M | [Wikipedia](https://en.wikipedia.org/wiki/Baku_City_Circuit) |
| Pit itkisi | 19.27 s (2026) | M | [F1 2026](https://www.formula1.com/en/latest/article/need-to-know-the-most-important-facts-stats-and-trivia-ahead-of-the-2026-azerbaijan-grand-prix.3PkKCxoeboOkSc18pCB2z) |
| DRS (2024-2025) | Zona 1: T2-dən 54 m sonra. Zona 2: T20-dən 347 m sonra | M | [FIA 2025](https://www.fia.com/system/files/decision-document/2025_baku_event_-_circuit_map_-_baku_2025.pdf), [RacingNews365](https://racingnews365.com/fia-makes-modifications-to-azerbaijan-gp-f1-track) |
| 2026 Straight Mode | T2-T3 arası və T19 çıxışından T1-ə. Overtake aşkarlanması T16-dan sonra, aktivləşmə T17 girişində | M | [F1 circuit guide](https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-baku-city-circuit.320UGBNQu2ALdgAtax1gRn) |

- **[N]** Brembo-nun T3 girişində 315 km/s rəqəmi T2-T3 arasında da uzun düz xətt olduğunu göstərir. "1 km qərbə düz xətt" T2-T3 və ya T4-T5 ola bilər, mənbələr dəqiqləşdirmir.
- **[N]** Pit girişi start xəttindən əvvəl, çıxışı ondan sonra, T1-dən əvvəl. Koordinatları, pit-leyn uzunluğu və qaraj sayı tapılmadı.
- FIA 2025 xəritəsində "46m before Turn 5" və "56m before Turn 16" mətnləri var, amma nəyə aid olduğu oxunmadı.

## Baryerlər, səth, kerblər və tribunlar

### Baryer və səth

- **[M]** Divarlar pistə çox yaxındır, run-off azdır ([Wikipedia](https://en.wikipedia.org/wiki/Baku_City_Circuit)). Birinci hissə baryer və hasarla əhatələnib ([Pirelli](https://www.pirelli.com/global/en-ww/race/racingspot/formula-1/f1-gp-everything-about-the-azerbaijan-grand-prix-53859)).
- **[M]** 2024: Neftçilər pr. üzərində ~1 km Geobrugg mDF350-3 qəlpə hasarı, birbaşa asfalta qoyulmuş beton bloklar üstündə ([Geobrugg](https://www.geobrugg.com/en/Baku-City-Circuit-207772.html)).
- **[M]** 2017 dəyişiklikləri: run-off divarları T1, T2, T3, T5, T8, T15-də geri çəkilib. TecPro T1, T3, T5, T7, T8, T15-də. SAFER baryer T13 və T19-un xaricində ([Motorsport Week 2017](https://www.motorsportweek.com/2017/06/21/15042), [Baku City Circuit](https://www.bakucitycircuit.com/news/97)). Motorsport Week tarixi 2017 kimi təsdiq edir, rəsmi səhifədə görünən "2027" parsinq xətasıdır.
- **[M]** 2021: T8 apeks kerbi və T12-də boyalı kerb çıxarılıb, pit girişinə 20 m əlavə TecPro ([Speedcafe](https://speedcafe.com/ten-track-changes-made-to-baku-street-circuit/)).
- **[M]** Kerblər çıxarılıb, yer boyanıb: T1 çıxışı, T3 və T5 apeksləri ([Baku City Circuit](https://www.bakucitycircuit.com/news/97)).
- **[M]** Səth asfaltdır, az aşındırıcı, tutuşu aşağı və qeyri-sabitdir ([F1 proqram 2025](https://raceprogramme.formula1.com/2025/azerbaijan/the-circuit), [Honda](https://global.honda/en/F1/race/2026/Azerbaijan/preview/)). Yenidən asfaltlanma: 2024-də T2-T3, T7-T8, T12-T13, 2026-da T2-T4 hissələri ([RacingNews365](https://racingnews365.com/fia-makes-modifications-to-azerbaijan-gp-f1-track)).
- **Daş döşəmə:** heç bir mənbədə pistdə daş döşəmə yoxdur. F1 fan bələdçisinin başlığında "cobbled streets" ifadəsi şəhərə aiddir ([F1 fan guide](https://www.formula1.com/en/latest/article/castle-walls-cobbled-streets-and-the-caspian-sea-the-ultimate-fan-guide-to.5wH9VzKCwC6EckJ7AadhKO)), pistə yox.
- **[N] Oyun üçün:** bütün dövrə boyu beton blok + qəlpə hasarı, qısa run-off və sonunda TecPro (T1, T2, T3, T5, T7, T8, T15, pit girişi), SAFER divar T13 və T19-da, düz boyalı kerblər T1 çıxışı, T3, T5, T8, T12-də.

### Tribunlar

Rəsmi sayt (bakucitycircuit.com) ilə GPGT arasında ziddiyyət olduqda rəsmi sayt götürülüb. GPGT köhnə döngə nömrələməsindən istifadə edir.

| Tribuna | Mövqe | Mənbə |
|---|---|---|
| Absheron | Start xətti və T1, pit binasının qarşısı | [GPGT](https://www.grandprixgrandtours.com/?p=19305) |
| İçərişəhər | T11-T12, qala divarları boyunca yoxuşun başında, Köhnə şəhərin giriş qapılarında | [Rəsmi](https://www.bakucitycircuit.com/grandstand/icheri-sheher) |
| Filarmoniya | T15-T16, Filarmoniya bağı, əyləc zonası, max 240 km/s | [Rəsmi](https://www.bakucitycircuit.com/grandstand/filarmoniya) |
| Azneft | T16-nın xarici tərəfi, Azneft meydanı, Tennis və Yaxt klublarının yanında | [Rəsmi](https://www.bakucitycircuit.com/grandstand/azneft) |
| Qız Qalası | Əsas düz xəttin əvvəli | [GPGT](https://www.grandprixgrandtours.com/?p=19305) |
| Sahil, Bulvar | Əsas düz xətt, T5-T6-ya baxır (F1X Bulvarı T20 yaxınlığına qoyur) | GPGT, [F1 Experiences](https://f1experiences.com/de/blog/where-to-watch-the-action-at-the-azerbaijan-gp) |
| Muğam | Ziddiyyət: düz xətt, T6-T7-yə baxır (GPGT) və ya T18 (F1X) | eyni |
| Xəzər | Düz xəttin daxili tərəfi, Bulvarın qarşısında | [GPGT](https://www.grandprixgrandtours.com/?p=19305) |

- **[N]** Düz xətt tribunlarının T5-T7-yə baxması o deməkdir ki, şəhərdaxili T5-T7 hissəsi Neftçilər prospektinə paralel və ona yaxın keçir.

## Landmarklar: əsas ölçülər var, binaların çoxu üçün yox

### Dövrədə mövqe

| Landmark | Döngə/hissə | Növ | Mənbə |
|---|---|---|---|
| Azadlıq meydanı, Government House | Start/finish, T1-T3 ətrafı, pit | M | [Wikipedia](https://en.wikipedia.org/wiki/Baku_City_Circuit), [RacingCircuits](https://racingcircuits.info/asia/azerbaijan/baku.html) |
| Qoşa Qala qapısı | T8-T10 | M | [RaceFans 2016](https://www.racefans.net/2016/06/03/first-onboard-lap-baku-city-circuit-revealed/) |
| İçərişəhər divarları | T7/T8-T12 | M | [Rəsmi](https://www.bakucitycircuit.com/grandstand/icheri-sheher), [Honda](https://global.honda/en/F1/race/2026/Azerbaijan/preview/) |
| Filarmoniya bağı | T15-T16 | M | [Rəsmi](https://www.bakucitycircuit.com/grandstand/filarmoniya) |
| Azneft meydanı, Tennis və Yaxt klubu | T16 | M | [Rəsmi](https://www.bakucitycircuit.com/grandstand/azneft) |
| Bulvar, Xəzər | T16-T20, son düz xətt, sağ tərəfdə | M/N | [F1 proqram](https://raceprogramme.formula1.com/2025/azerbaijan/the-circuit) (sahil boyu), tərəf N |
| Qız qalası | Son düz xəttin sol tərəfi, bir neçə on metrdən ~150 m-ə | N | yoxlanmalı |
| Xalça Muzeyi, Kiçik Venesiya | Düz xəttin Azneft (qərb) ucu, sağ tərəf | N | yoxlanmalı |
| Park Bulvar | Təxminən köhnə şəhərin qarşısı | N | yoxlanmalı |
| Alov qüllələri | T15-T16 arxasında fon, Azneftdən ~1-1.5 km | N | şəhərin hər yerindən görünür [M]: [Azerbaijan.Travel](https://azerbaijan.travel/luxurious-trio-skyscrapers-flame-towers) |
| İstiqlaliyyət küçəsi, İsmailiyyə | T13-T14 | N | yoxlanmalı |
| Bakı Gözü | T16-dan sonra, arxa fon | N | aşağı prioritet |

### Ölçü, forma, material

| Obyekt | Ölçü və forma | Material/rəng | Mənbə |
|---|---|---|---|
| Qız qalası | 29.5 m hündürlük (UNESCO-nun yapon xülasəsi 32 m), 16.5 m diametr, divar altda 5 m, üstdə 3.2-4.2 m. Silindr, 8 mərtəbə, şərqə baxan çıxıntı (buttress), dar pəncərələr | Boz əhəngdaşı və gips, ağ-qara zolaqlı görünüş | [Wikipedia](https://en.wikipedia.org/wiki/Maiden_Tower_(Baku)) |
| Qala divarları | 8-12 m hündürlük, 3.5 m qalınlıq, ~500 m qalıb (əvvəl ~1500 m). İçərişəhər 21.5 ha | Əsasən 12-ci əsr | [Wikipedia](https://en.wikipedia.org/wiki/Baku_Fortress_Wall), [UNESCO](https://whc.unesco.org/en/list/958/) |
| Qoşa Qala qapısı | 12-ci əsr, ölçü yoxdur. Yanında köçürülmüş Zülfüqar xan qapısı | 2019-dan bərpa | [Wikipedia](https://en.wikipedia.org/wiki/Paired_Fortress_Gates), [İçərişəhər](https://icherisheher.gov.az/en/activity/restorations/parnye-vorota) |
| Şirvanşahlar sarayı | İçərişəhərin ən yüksək nöqtəsi. 2 mərtəbə, 52 otaq, səkkizguşəli Divanxana, daş günbəzlər, minarə | Bakı əhəngdaşı, türbə günbəzi əvvəl firuzəyi | [Wikipedia](https://en.wikipedia.org/wiki/Palace_of_the_Shirvanshahs) |
| Government House | Stalin barokkosu, 1936-1952, 5500 nəfərlik. Qarşısında Azadlıq meydanı və bayraq | Hündürlük/ölçü mənbəsiz | [Wikipedia](https://en.wikipedia.org/wiki/Government_House,_Baku) |
| Alov qüllələri | 182 m, 165 m, 161 m. 33/30/28 mərtəbə. 10 000+ LED | Şüşə. Gecə alov, bayraq rəngləri, bayraq tutan fiqur animasiyası | [Wikipedia](https://en.wikipedia.org/wiki/Flame_Towers) |
| Filarmoniya | 1910-1912, İtalyan intibahı, Monte-Karlo kazinosu nümunəsi, 4.6 ha bağda | Ölçü yoxdur | [Wikipedia](https://en.wikipedia.org/wiki/Azerbaijan_State_Philharmonic_Hall) |
| Nizami heykəli | 6 m bürünc + 9 m səkkizüzlü qırmızı qranit postament, cəmi ~15 m | Bürünc, qırmızı daş | [Wikipedia](https://en.wikipedia.org/wiki/Monument_to_Nizami_Ganjavi_in_Baku) |
| Xalça Muzeyi | "Bükülmüş xalça" forması, Franz Janz, 2014 | Ölçü yoxdur | [Wikipedia](https://en.wikipedia.org/wiki/Azerbaijan_Carpet_Museum) |
| Bulvar obyektləri | Bakı Gözü 60 m. Park Bulvar (2010). Paraşüt qülləsi. Bulvar 3.75 km | | [Wikipedia](https://en.wikipedia.org/wiki/Baku_Boulevard) |

**[N] Palitra və miqyas təklifləri** (mənbəsiz, ümumi bilik):

- Divar, Qız qalası, Şirvanşahlar, köhnə evlər: qum-bej və boz-oxra, təxminən `#C8B48A`-`#A89870`, qalada tünd boz zolaqlar.
- Government House, Filarmoniya, neft bumu fasadları: açıq krem, təxminən `#DCCFAE`.
- Alov qüllələri gündüz mavi-boz şüşə, gecə animasiya. Bayraq rəngləri `#00B5E2`, `#EF3340`, `#509E2F`.
- 1 voksel = 1 m miqyasında: Qız qalası 17 voksel diametr, 30 hündürlük. Divarlar 3-4 voksel qalın, 8-12 hündür, dişli bürclərlə. Alov qüllələri lazım olsa kiçildilməlidir.
- Government House: 10-13 mərtəbəli simmetrik U/E formalı blok, mərkəzi qüllə ilə. Mənbədə təsdiqlənmədi.
- İçərişəhər evləri: 2-3 mərtəbəli düz damlı əhəngdaşı kublar, taxta/şüşəli eyvanlar. Mənbədə təsdiqlənmədi.
- 2024-2026 yarışları sentyabr axşamına keçib, yol bağlanmaları 15-23 sentyabr idi ([rəsmi](https://www.bakucitycircuit.com/news/from-15-september-road-closures-will-be-implemented-on-streets-within-the-baku-city-circuit)). Qürub/gecə işıqlandırması məntiqlidir.

### TV kadrlarında görünmə prioriteti

F1 və Sky ən çox qala hissəsini, köhnə şəhər divarlarını, dəniz kənarı düz xətti və Alov qüllələrini vurğulayır ([F1 fan guide](https://www.formula1.com/en/latest/article/castle-walls-cobbled-streets-and-the-caspian-sea-the-ultimate-fan-guide-to.5wH9VzKCwC6EckJ7AadhKO), [Sky Sports](https://www.skysports.com/f1/grandprix/azerbaijan/circuit-guide)). Kamera sıralaması üçün mənbə yoxdur, aşağıdakı sıra **[N]**-dir:

1. İçərişəhər divarları, bürclər, Qoşa Qala (T7-T12)
2. Xəzər, Bulvar, dəniz kənarı düz xətt
3. Alov qüllələri və LED animasiyası
4. Government House və Azadlıq meydanı (start, pit)
5. Qız qalası
6. Filarmoniya və bağ (T15-T16)
7. Xalça Muzeyi, Park Bulvar
8. Şirvanşahlar, Nizami heykəli, Bakı Gözü (aşağı detal və ya buraxmaq)

## Bitki örtüyü: növlər məlumdur, yerləri yox

- **[M]** Bulvar idarəsinin rəsmi kataloqu ~38 növ verir ([səh. 1](https://www.bulvar.gov.az/en/park/greenery), [2](https://www.bulvar.gov.az/en/park/greenery?page=2), [3](https://www.bulvar.gov.az/en/park/greenery?page=3), [4](https://www.bulvar.gov.az/en/park/greenery?page=4)). Kataloqda say və mövqe yoxdur, səhifələmə qeyri-sabitdir.

| Qrup | Növlər (kataloqdan) |
|---|---|
| Palmalar | xurma palması, Chamaerops (yelpik palma), Cycas |
| Şam, sərv | Eldar şamı, pinya şamı, Aralıq dənizi sərvi, Arizona, Leyland, Nootka sərvləri, Himalay sidri, şərq tuyası, qaraçöhrə |
| Enliyarpaqlı | şərq çinarı, piramidal qovaq, evkalipt, zeytun, daş palıd, at şabalıdı, maqnoliya, vələs, göyrüş, Yapon soforası, Parrotia |
| Kollar | ligustrum, zirinc, kamelya, fotiniya, pittosporum, dəfnə, kotoneaster, pirakanta, viteks, Avropa erğuvanı |
| Sukkulentlər | aqava, saquaro, opunsiya, exinokaktus, baobab |

- **[M]** Bulvarda 3500+ ağac, kol və gül növü, 56 000+ ekzotik bitki. Park Bulvar ətrafında ~40 böyük kaktus, Kukla Teatrının yanında baobablar ([Meydan TV](https://www.meydan.tv/en/?p=181460)).
- **[M]** 2010-da Bulvar üçün ~300 zeytun ağacı və ~3000 kol gətirilib ([RFE/RL](https://www.rferl.org/a/Azerbaijans_Extravagant_Olive_Trees/1971187.html)).
- **[M]** İqlim yarımquraqdır (BSk), Abşeron ölkənin ən quraq hissəsidir, xəzri küləyi 144 km/s-ə çatır ([Wikipedia: Baku](https://en.wikipedia.org/wiki/Baku)).
- **[N] Oyun üçün:** dəniz kənarında palma və zeytun, hündür siluet kimi sərv və şam, prospektlərdə çinar, Park Bulvar yanında kaktus/aqava ləkələri. İçərişəhərin dar küçələrində ağac az olmalıdır (peyk şəkli ilə yoxla).
- Tut, zeytun xaricində küçə ağacları, oleandr, çəmən növləri təsdiqlənmədi. Ağacların pistin üstünə əyildiyi iddiası yalnız oxucu şərhindədir ([RaceFans](https://www.racefans.net/2016/06/03/first-onboard-lap-baku-city-circuit-revealed/)).

## Açıq geo data və lisenziyalar

| Mənbə | Nə verir | Lisenziya | Qeyd | Növ |
|---|---|---|---|---|
| [bacinger/f1-circuits `az-2016.geojson`](https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/az-2016.geojson) | Pistin LineString-i, 86 nöqtə, qapalı | MIT, © 2019-2025 Tomislav Bacinger | bbox `[49.830927, 40.362541, 49.855189, 40.376148]`, start/son `[49.853247, 40.372688]`. Qeyri-rəsmi, Google My Maps-dən çəkilib | M ([repo](https://github.com/bacinger/f1-circuits)) |
| OpenStreetMap | Küçə xətləri, binalar (`height`, `building:levels`, `roof:shape`), ağaclar, parklar | ODbL 1.0 | Pist adi küçələr kimi xəritələnib (məs. way [1279671250](https://www.openstreetmap.org/way/1279671250) `highway=primary`). Düzəliş: yerli çıxarışda 8 `highway=raceway` birləşdiricisi (T1, T2, T3, T4, T7, T12 çıxışı, T16, sahil keçidi) və "Pit Lane" (way 1513267145) var, circuit relation yoxdur | M (tag), N (lisenziya primar səhifədən oxunmadı) |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | 30 m relyef, COG, `s3://copernicus-dem-30m/` | Copernicus lisenziyası ([PDF](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)), pulsuz | DSM-dir (bina və ağac daxil). Okean tayllarında data yoxdur. Earth Engine-də `COPERNICUS/DEM/GLO30` | M |
| [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) | Bina konturları, bəzilərində hündürlük (qalanı -1) | CDLA Permissive 2.0 | GeoJSON, EPSG:4326, `dataset-links.csv` vasitəsilə | M |
| SRTM 1" (`elevation-tiles-prod` AWS, tayl N40E049) | 30 m relyef (DSM) | NASA, public domain | İstifadə olunan mənbə budur: GLO-30-da Azərbaycan taylı yoxdur. Kəsik: `tools/geo/baku-srtm1.json` | M |
| Sentinel-2 | 10 m peyk şəkli | Copernicus, pulsuz | İzləmə üçün aşağı rezolyusiya | N |
| Google/Bing/Maxar | Yüksək rezolyusiyalı peyk | Adətən oyunda paylamaq olmaz | Yalnız vizual istinad kimi | N |

- **[N]** bacinger xəttinin haversine uzunluğu ~5986 m-dir (rəsmi 6003 m), orta nöqtə aralığı ~70 m. Yarış oyunu üçün kobuddur, hamarlanmalı və ya yenidən çəkilməlidir.
- **[N]** bbox təxminən 2.1 km (şərq-qərb) x 1.5 km (şimal-cənub) sahə verir. 1 m voksel miqyasında bu, kənar zonalarla birlikdə ~3 x 2.5 km xəritə deməkdir.
- **[N]** OSM ODbL-də render edilmiş oyun xəritəsi adətən "produced work" sayılır, "© OpenStreetMap contributors" atributu kifayətdir. Xam OSM verilənlər bazasını oyunla paylasanız share-alike tətbiq olunur.
- **[N]** GLO-30 şaquli xətası pistin 27 m-lik ümumi fərqinə yaxındır, ona görə DEM birbaşa istifadə edilməməli, hamarlanmalı və məlum nöqtələrə bağlanmalıdır.
- **[N]** Overpass sorğuları (overpass-turbo.eu, bbox `40.355,49.82,40.38,49.86`):
  - Raceway yoxlaması: `[out:json];(way["highway"="raceway"](40.355,49.82,40.38,49.86);relation["type"="circuit"](40.355,49.82,40.38,49.86););out geom;`
  - Küçələr: `[out:json];way["highway"](40.355,49.82,40.38,49.86);out geom;`
  - Binalar: `[out:json];(way["building"](40.355,49.82,40.38,49.86);relation["building"](40.355,49.82,40.38,49.86););out tags geom;`
  - Ağaclar: `node["natural"="tree"](40.355,49.82,40.38,49.86);out;` və `way["natural"="tree_row"]`, `way["leisure"="park"]`

## Çatışmayanlar və necə yoxlamaq olar

| Çatışmayan | Niyə vacibdir | Necə yoxlamaq |
|---|---|---|
| T5-T7, T9-T14, T17-T20 istiqamətləri | Pistin forması səhv olar | Həll olunub: OSM həndəsəsindən (yuxarıdakı cədvəl). FIA xəritəsi ilə göz yoxlaması hələ edilməyib |
| Hər döngənin küçəsi | Xətti OSM-ə yapışdırmaq üçün | Həll olunub: OSM raceway birləşdiriciləri marşrutu təyin edir |
| En (T8/T9 xaricində) | Yol meshi | OSM `width`/`lanes` tag-ları, peykdə divardan divara ölçmə |
| Döngə üzrə hündürlük | Yoxuş/eniş hissi | Həll olunub: `track.json` `elev` (SRTM forması, rəsmi iki nöqtəyə kalibrlənib). Mütləq dəqiqlik ±2-3 m |
| Pit-leyn uzunluğu, giriş/çıxış nöqtələri, qaraj sayı | Pit modeli | Peyk şəkli, FIA xəritəsi |
| Government House, Filarmoniya, Xalça Muzeyi, Park Bulvar, Qoşa Qala ölçüləri | Bina modelləri | OSM `height`/`building:levels`, Microsoft footprint, foto |
| Qız qalasının pistdən görünməsi və məsafəsi | Kadr kompozisiyası | Onboard video, OSM-də məsafə ölçmə |
| Ağacların mövqeyi | Səhnə | OSM `natural=tree`, peyk |
| Lampa dirəkləri, tribuna tutumu, baryer km-i | Detal assetləri | Foto/video, mənbə tapılmadı |
| OSM-də raceway/circuit relation | Hazır xətt ola bilər | Həll olunub: raceway birləşdiriciləri var, relation yoxdur |
| Azərbaycan GLO-30 taylının buraxılıb-buraxılmadığı | Relyef mənbəyi | AWS-də `N40_00_E049_00` tipli taylı yoxla (ad təxmindir), yoxdursa SRTM |
| Microsoft footprint hündürlük əhatəsi Bakı üçün | Bina hündürlükləri | Quadkey faylını yüklə, `height != -1` say |

## Nəticə

Data problemi "çox az" deyil, "yanlış yerdə" problemidir. Ümumi rəqəmlər rəsmi və dəqiqdir, landmarkların tarixi ölçüləri yaxşı sənədləşib, amma oyun üçün ən vacib olan şey, yəni döngələrin dəqiq həndəsəsi və küçələrə bağlılığı, heç bir mətn mənbəyində yoxdur və yalnız vizual izləmə ilə əldə edilə bilər. Video oyun bələdçiləri (TrackTitan, SimRacingSetup, F1DA) bir-biri ilə ziddiyyət təşkil edir, ona görə istiqamət üçün onlara etibar etmək olmaz. FIA xəritəsi və peyk şəkli yeganə etibarlı arbitrdir.

İkinci nəticə: 26.8 m hündürlük fərqi 30 m DEM-in xəta həddinə yaxındır, ona görə relyef "ölçülmüş" yox, "dizayn edilmiş" olmalıdır. DEM yalnız formanı verir, rəqəmlər F1-in iki nöqtəsinə (-24 m, T13 zirvə) bağlanmalıdır.

## Xəritə üçün növbəti addımlar

1. **Baza xətt:** `az-2016.geojson`-u yüklə (MIT, atributu saxla). Lokal metrik proyeksiyaya (UTM 39N) çevir.
2. **Yenidən çəkmə:** Overpass ilə bbox-dakı `highway` way-lərini çək. bacinger nöqtələrini ən yaxın küçə xəttinə yapışdır, sonra spline ilə hamarla və uzunluğu 6003 m-ə kalibrlə.
3. **Döngə istiqamətləri:** FIA 2025 xəritə PDF-ini şəkil kimi xəttin üzərinə qoy. T5-T7, T9-T14, T17-T20-ni burada həll et, ziddiyyətli cədvəli yenilə.
4. **En:** qala hissəsini (T8-T12) 7.6 m qur. Digər hissələri peykdə ölç, ölçənə qədər 10-15 m müvəqqəti dəyər istifadə et.
5. **Relyef:** Copernicus GLO-30 taylını yüklə, bbox-a kəs, binaları maskala və güclü hamarla. Dəniz kənarını -24 m-ə, T13-ü +2.8 m-ə bağla. Xəzəri -29 m-də düz müstəvi et.
6. **Binalar:** OSM binalarını `height` və ya `building:levels x 3 m` ilə ekstrud et. Boşluqları Microsoft footprint ilə doldur. Yalnız pistdən ~200-300 m zolaq üçün detal, qalanı aşağı detallı blok.
7. **İlk modellənəcək landmarklar:** İçərişəhər divarları və Qoşa Qala (8-12 m, 3.5 m qalın), Government House (start fonu), Alov qüllələri (LED animasiya ilə fon), Qız qalası (29.5 m x 16.5 m silindr). Sonra Filarmoniya və Azneft meydanı (T15-T16).
8. **Pist mebeli:** modul assetlər: beton blok + qəlpə hasarı, TecPro yığını, SAFER divar (T13, T19), tribuna modulu (Absheron, İçərişəhər, Filarmoniya, Azneft rəsmi mövqelərə görə).
9. **Bitki:** OSM `natural=tree` və `leisure=park` ilə yerləri, Bulvar kataloqundan növləri götür. Palma, zeytun, sərv, şam və çinar üçün 5-6 voksel ağac şablonu kifayətdir.
10. **Atribut:** oyunda "© OpenStreetMap contributors", Copernicus DEM atributu və bacinger MIT bildirişini kreditlərə əlavə et. Google/Bing peykini yalnız istinad üçün istifadə et, oyuna daxil etmə.
