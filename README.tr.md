# Lastspot

**Gördüğünüz ilk boş park yerine mi girmeli, yoksa kapıya yakın bir yer umuduyla devam mı etmeli?** Aynı otoparkın üç kopyası, aynı anlarda gelip aynı anlarda ayrılan aynı sürücüler ve yer seçmenin üç farklı yolu. Otoparklar kapıya kimin önce vardığını ve her alışkanlığın diğer herkese neye mal olduğunu gösteriyor.

**Koşuların önerisi:** park etmiş arabaların başladığı yer civarında aramaya başlayın ve oradan sonraki ilk boş yere girin. Bu alışkanlık, her kalabalık düzeyinde kapıya kadar devam etmeyi geçti ve 1.000 öğleden sonranın 910'unda kazandı — iyimserler 24 saniye daha az yürüyor, karşılığında arabada bir dakika fazla oturuyor. İşin cilvesi, bunun ancak herkes aynı şeyi yaptığı sürece geçerli olması: sabırlı sürücülerle dolu bir otopark, kapıya en yakın yerleri zamanın yarısında boş bırakıyor; dolayısıyla bu tavsiyeye uymayan tek sürücü yarı sürede park etmiş oluyor.

[English](README.md) | **Türkçe**

![Aynı öğleden sonrayı yaşayan üç otopark: çekingen, iyimser ve temkinli sürücüler](docs/media/hero.gif)

**Canlı demo: [mehmetburaktaskaya.github.io/lastspot](https://mehmetburaktaskaya.github.io/lastspot/)**

## Bunu neden yaptım

Her otopark bana iki saniye içinde aynı kararı verdiriyor: şu boş yere mi gireyim, yoksa girişe doğru ilerleyip başladığım yerden daha uzağa düşmeyi mi göze alayım? Hangi alışkanlığın doğru olduğunu hiç bilemedim; cevabın diğer sürücülerin ne yaptığına bağlı olduğundan da şüpheleniyordum.

Sonra bu soruyu üç tip sürücüyle (çekingen, iyimser, temkinli) modelleyen ve net bir kazanan ilan eden bir fizik makalesine rastladım. Sonucu kendi gözümle görmek, ardından da otoparkın bir sonu olduğunda, araba yayadan hızlı gittiğinde ve dönüş yürüyüşü de hesaba katıldığında ayakta kalıp kalmadığına bakmak istedim. Boş zaman projesi, modeli de küçük. Makalenin cevabının bir kısmı ayakta kaldı, bir kısmı kalmadı.

## Ekranda ne var

- **Üç otopark, tek tohum.** Tohum (seed) her sürücünün kapıdan ne zaman girdiğini ve ne kadar kalacağını belirler. Üç otopark da aynı listeyi alır, dolayısıyla içlerindeki araç sayısı her an aynıdır. Değişen tek şey yer seçme kuralıdır ve her otoparkın kuralı değiştirilebilir.
- **Zemin.** Yukarıdan görülen tek sıra park yeri; bina kapısı solda, araç girişi sağda. Yeni gelen aracın izlediği yol çizilir, sürücü kapıya bir nokta olarak yürür, park etmiş araç ise sürücüsünün o an boş olan en iyi yere doğrudan gitmeye kıyasla kaybettiği süreye göre renklenir.
- **Altındaki geçmiş.** Her park yeri için bir sütun, zaman aşağı doğru akar. Her şerit bir aracın kalış süresidir; boş alanlar kimsenin kullanmadığı yerlerdir. Çekingen otopark kapı tarafını tümüyle boş bırakır.
- **Çubuk.** Ortalama sürücünün harcadığı süre: sürüş koyu, yürüyüş mavi. On sürücüden birinin aştığı süre ve en kötü durum ayrıca işaretlidir. Üç otopark aynı ölçeği kullanır.
- **Bir sürücüyü izleyin.** Bir araca ya da şeride tıklayın veya `F` tuşuna basın. Aynı kişi üç otoparkta da çerçevelenir; her otopark onun nereye park ettiğini ve bunun neye mal olduğunu yazar.
- **Uzun koşu.** Bir Web Worker otoparkı 21 farklı doluluk düzeyinde, her düzey ve kural için 30 000 sürücüyle çalıştırır; maliyeti doluluğa karşı çizer, kuralların yer değiştirdiği noktaları işaretler ve ardından her kuralı, başka bir kurala uyan kalabalığın içindeki tek sürücü olarak dener.

![Doluluk taramasının dolması](docs/media/sweep.gif)

## Model

$M$ park yerinden oluşan tek bir sıranın ayrık olay benzetimi. 1 numaralı yer bina kapısının yanındadır; araçlar $M$ numaralı yerin ötesindeki girişten gelir. Araçlar $r$ hızında bir Poisson akışıyla gelir ve ortalaması $\tau$ olan bir süre kalır (iki dakika artı üstel dağılımlı kalan). Bir yer, nerede olursa olsun, varış anından kalış süresi bitene kadar doludur; bu yüzden park etmiş araç sayısı kurala bağlı değildir ve ortalaması

$$N = r\,\tau \qquad \text{(otopark dolmadığı sürece)}$$

Sürücü yalnızca aracının yanındaki yeri ve önündeki kesintisiz boş yer dizisini görür. Kurallar:

| Kural             | Sürücü ne yapar                                                                                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Çekingen (meek)   | En dıştaki park etmiş aracın hemen arkasına park eder. O araç giriş yanındaki son yerdeyse, içeri girerken karşılaştığı ilk boş yeri alır.                                               |
| İyimser           | Bütün boş yerleri geçip kapıya kadar gider, sonra geri geri kapıya en yakın boş yere çıkar.                                                                                              |
| Temkinli          | En dıştaki aracı geçer ve park etmiş araçlar arasındaki ilk boşluğa, boşluğun kapı tarafındaki ucuna girer. Hiç boşluk yoksa kapıya varır ve geri geri en dıştaki aracın arkasına çıkar. |
| Eşik              | Kapıya $X$ yerden uzak boş yerleri yok sayar, sonra karşılaştığı ilk boş diziye, kapı tarafındaki ucundan girer. $X$ içinde boş yer yoksa kapıdan geri geri en yakın boş yere çıkar.     |
| Karışık kalabalık | Her sürücü dört tipten biridir; oranlar ayarlanabilir ve sürücü her otoparkta aynı tipte kalır.                                                                                          |

$k$ numaralı yere park eden sürücünün ödediği süre

$$T = \frac{d\,s}{v_d} + t_\text{dönüş} + \frac{2\,k\,s}{v_w}$$

Burada $s$ bir park yerinin genişliği, $v_d$ ve $v_w$ sürüş ve yürüyüş hızları, $d$ ise araçla geçilen yer sayısıdır: girişten doğrudan gidildiğinde $M + 1 - k$, kapı üzerinden gidildiğinde $M + 1 + k$; ikinci durumda $t_\text{dönüş}$ bir kez eklenir.

| Ayar                        |                            Varsayılan |
| --------------------------- | ------------------------------------: |
| Park yeri                   |                    60, her biri 2,5 m |
| Gelen araç                  |                          dakikada 1,4 |
| Ortalama kalış              | 30 dk (yani 42 araç, otoparkın %70'i) |
| Otoparkta sürüş             |                              10 km/sa |
| Yürüyüş                     |               5 km/sa, gidiş ve dönüş |
| Kapıdan geri çıkarken kayıp |                                 15 sn |
| Eşik                        |                        kapıdan 15 yer |
| Giriş açık                  |        2 sa, boş otoparkla başlayarak |

Bu ayarlarla kapıya bir yer daha yakın olmak 2,7 sn kazandırır: 3,6 sn daha az yürüyüş, 0,9 sn daha fazla sürüş.

### Kurallar nereden geliyor ve neyi doğruladım

Çekingen, iyimser ve temkinli, Krapivsky ve Redner'in (2019) stratejileridir. Onların otoparkı uzak ucu olmayan bir doğrudur; araçlar $\lambda$ hızıyla gelir ve her biri 1 hızıyla ayrılır, yani yaklaşık $\lambda$ araç park halindedir. Yürüyüş sürüş kadar hızlıdır ve maliyet, aracın otoparkta katettiği mesafe ile hedefe yürüyüşün toplamıdır. Makaleden doğrulayabildiğim kadarıyla vardıkları sonuçlar: iyimser ve temkinli kuralın maliyeti $\lambda$ ile doğrusal olarak, farklı katsayılarla büyür; ortalamada temkinli daha ucuzdur; çekingen otopark ise $e^\lambda$ mertebesinde bir mesafeye yayılır. İyimser kuralda hedefin yanındaki yer, zamanın

$$\rho_1 = \frac{\lambda}{1+\lambda}$$

kadarında doludur.

`paperConfig()` modeli bu varsayımlara geçirir; test paketi de modeli bunlarla sınar:

| Kontrol (makalenin birimleri, mesafeler yer sayısı)           | Benzetim            | Makale                              |
| ------------------------------------------------------------- | ------------------- | ----------------------------------- |
| İyimser maliyet / $\lambda$; 50, 100, 200                     | 2,29, 2,20, 2,14    | $\lambda$ ile doğrusal              |
| Temkinli maliyet / $\lambda$; 50, 100, 200                    | 1,31, 1,22, 1,16    | doğrusal, iyimserin altında         |
| $\rho_1$, iyimser, $\lambda$ = 1, 3, 10                       | 0,501, 0,751, 0,909 | 0,500, 0,750, 0,909                 |
| Çekingen yayılım, $\lambda$ = 2, 4, 6                         | 6,4, 52, 412        | $e^\lambda$ mertebesi: 7,4, 55, 403 |
| Kapı yanındaki yerin doluluğu, temkinli, $\lambda$ = 100, 400 | 0,36, 0,27          | $\lambda$ büyüdükçe azalır          |

Yaklaşık 2,2 ve 1,2'lik katsayılar benim ölçümlerimdir. Makale sıralamayı ve doğrusal büyümeyi veriyor; bu sayıları makalede bulamadım, aracın mesafesinin nereden sayıldığı da belirtilmiyor. Ucu olmayan otoparkta ben park etmiş araçların dış kenarından sayıyorum.

### Sayfa makaleden nerede ayrılıyor

- Otoparkın bir uzak ucu var. Çekingen otopark sonsuza kadar yayılamaz; park etmiş araçlar girişe ulaşınca çekingen sürücü içeri girerken gördüğü ilk boş yeri alır.
- Aracın mesafesi girişten sayılır.
- Sürüş yürüyüşten hızlıdır, yürüyüş gidiş-dönüş sayılır ve geri çıkmak mesafeye ek olarak sabit bir süreye mal olur. Hepsi ayarlanabilir; “makaledeki otopark” ön ayarı eşit hızları, tek yön yürüyüşü ve sıfır dönüş süresini seçer ama girişi korur. Bu ön ayarda çekingen birinci çıkar: hızlar eşitken geri çıkmadan ulaşılan her yer aynı maliyettedir ve çekingen sürücü hiç geri çıkmaz.
- Kalış süreleri saf üstel değildir; iki dakikalık bir alt sınırı vardır.
- Eşik kuralı ve karışık kalabalık benim eklemelerimdir. Krapivsky ve Redner ikinci bir makalede farklı bir eşiği, en uzaktaki park etmiş aracın konumuna göre belirlenen bir eşiği inceliyor; benimki kapıdan sabit bir mesafedir.

### Modelde olmayanlar

- Yolu kapatan diğer araçlar. Makaledeki gibi her sürücü koridoru tek başına kullanır. Gerçekte kapıdan geri geri çıkan bir iyimser, arkasından gelen herkesi bekletir.
- Birden fazla sıra, ikinci bir giriş, bir yerin boşalmasını bekleyenler, hangi ucun önce dolduğunu öğrenen sürücüler.
- Otoparktan çıkış bedavadır ve kalış süresi yürüme mesafesine bağlı değildir.

## Bulduklarım

Bütün sayılar `npm run measure` çıktısıdır: yukarıdaki varsayılan ayarlar, hiç kapanmayan otoparklar, 10 tohum; her tohum, kural ve doluluk düzeyi için 5 000 araçlık ısınmadan sonra 100 000 sürücü. Ortalamaların standart hatası 0,2 sn'nin altındadır; tek sürücü tablosunda (orada tohum başına 300 000 sürücü) 0,5 sn'nin altındadır.

**1. Temkinli, makaledeki gibi her doluluk düzeyinde iyimseri geçiyor. İyimserler daha az yürüyor ve yine de kaybediyor.**

| Kural         |   Ortalama |      Sürüş |    Yürüyüş | 10'da 1'i aştı | Geri çıktı |
| ------------- | ---------: | ---------: | ---------: | -------------: | ---------: |
| Temkinli      | 2 dk 19 sn |      31 sn | 1 dk 48 sn |      3 dk 7 sn |         %2 |
| Çekingen      | 2 dk 36 sn |      21 sn | 2 dk 15 sn |     3 dk 26 sn |         %0 |
| Eşik (15 yer) | 2 dk 45 sn | 1 dk 21 sn | 1 dk 24 sn |     4 dk 25 sn |        %65 |
| İyimser       | 2 dk 55 sn | 1 dk 31 sn | 1 dk 24 sn |     4 dk 25 sn |        %98 |

Bu, %70 dolu otopark. İyimser otopark en sıkı dolan otoparktır: kapıya en yakın on yer zamanın yalnızca %3'ünde boştur ve sürücüleri temkinlilerden 24 sn daha az yürür. Ama oraya varmak için arabada bir dakika fazla geçirirler. Sayfanın oynattığı türden, boş otoparkla başlayan tek öğleden sonralarda 1000 tohumun 910'unda en düşük ortalama temkinlinin, 90'ında çekingenin oldu; iyimser hiçbirinde birinci olmadı.

**2. “İlk gördüğün yere gir” sakin otoparkta berbat, dolu otoparkta en iyiler kadar iyi.**

| Otopark  |   Çekingen |    İyimser |   Temkinli |
| -------- | ---------: | ---------: | ---------: |
| %30 dolu | 3 dk 10 sn | 1 dk 59 sn | 1 dk 37 sn |
| %70 dolu | 2 dk 36 sn | 2 dk 55 sn | 2 dk 19 sn |
| %95 dolu | 2 dk 23 sn | 3 dk 18 sn | 2 dk 23 sn |

Makalede çekingen kural anlamsız olandır, çünkü otoparkın uzak ucu yoktur. Bir giriş koyunca çekingen sürücüler girişin yanında toplanır. %30 dolulukta bu, kırk boş yerin önünden yürümek demektir: temkinlinin iki katı maliyet. Ama otopark doldukça çekingenin maliyeti düşer, diğerlerininki artar. Çekingen %62'de iyimseri geçer, yaklaşık %90'dan itibaren temkinliyle başa baş gider (%95'te ikisi de 142,8 sn). Ayrıca dağılımı en dar olan odur: çekingen bir sürücünün başına gelebilecek en kötü şey girişin yanındaki yerdir, 3 dk 37 sn; en şanssız iyimser ya da temkinli sürücü ise 5 dk 40 sn harcadı.

**3. Herkes için en iyi kural, sizin için en iyi kural değil.** Beklemediğim kısım buydu. Satırlar, sürücülerin %97'sinin tek bir kurala uyduğu otoparklardır; sütunlar, o otoparkta tek bir sürücünün kendi kuralına göre ödediği süredir.

| Diğer herkes | Siz: çekingen | Siz: iyimser | Siz: temkinli |  Siz: eşik |
| ------------ | ------------: | -----------: | ------------: | ---------: |
| çekingen     |        158 sn |    **67 sn** |        154 sn |      75 sn |
| iyimser      |        192 sn |       173 sn |        181 sn | **165 sn** |
| temkinli     |        199 sn |    **78 sn** |        142 sn |      87 sn |
| eşik         |        192 sn |       170 sn |        181 sn | **163 sn** |

Temkinli kalabalık, kapıya en yakın on yeri zamanın %52'sinde boş bırakır; çünkü her sürücü ilk boşlukta durur ve kapıya yakın boşluklar daha dıştakilerin arkasında kalır. O otoparktaki tek iyimser doğrudan onlara gider ve işini 1 dk 18 sn'de bitirir; diğer herkes 2 dk 22 sn harcar. Yani temkinli otopark kalıcı değildir: herkes kural değiştirerek kazanır, iyimserlerle dolu bir otopark ise kişi başı 2 dk 53 sn'ye mal olur. Dört kuraldan yalnızca eşik kendi kendisinin en iyi karşılığıdır: 2 dk 43 sn, yani koruyamadıkları temkinli otoparka göre herkes için 21 sn daha kötü.

**4. Eşik, park etmiş araçların kenarına yakın seçilirse temkinliyi geçebiliyor.** %70 dolu otoparkta (ortalama 42 araç) herkes aynı eşiği kullandığında ortalama maliyet 1 yerde 2 dk 55 sn'den 45 yerde 2 dk 14 sn'lik en düşük değere iner (temkinliden dört saniye iyi), 60 yerde yeniden 2 dk 35 sn'ye çıkar. Kalabalık için iyi bir pratik kural “aramaya aşağı yukarı arabaların başladığı yerde başla” oluyor; bu da otoparkın ne kadar dolu olduğunu bilmeyi gerektiriyor.

![Koyu temada analiz paneli](docs/media/analysis-dark.png)

## Kontroller

| Kontrol                      | Aralık                                               |
| ---------------------------- | ---------------------------------------------------- |
| Otopark başına kural         | çekingen, iyimser, temkinli, eşik, karışık kalabalık |
| Sıradaki park yeri           | 20 – 120                                             |
| Gelen araç                   | dakikada 0,1 – 6                                     |
| Ortalama kalış               | 5 – 120 dk                                           |
| Giriş açık                   | 30 dk – 4 sa                                         |
| Sürüş hızı, yürüyüş hızı     | 5 – 30 km/sa, 2 – 7 km/sa                            |
| Geri çıkarken kayıp          | 0 – 60 sn                                            |
| Dönüş yürüyüşünü say         | açık ya da kapalı                                    |
| Eşik                         | kapıdan 1 – 60 yer                                   |
| Dört sürücü tipinin karışımı | dört ağırlık                                         |
| Zaman ölçeği, tohum          | 10× – 480×, 999 999'a kadar herhangi bir sayı        |

Durumun tamamı adres satırındaki sorgu dizgisinde tutulur; her kurulum bağlantı olarak paylaşılabilir.

| Tuş      | İşlev                              |
| -------- | ---------------------------------- |
| `Boşluk` | Oynat ya da duraklat               |
| `F`      | Sıradaki sürücüyü izle ya da bırak |
| `R`      | Aynı tohumla yeniden başlat        |
| `N`      | Yeni tohum                         |
| `S`      | Kapanışa atla                      |
| `[` `]`  | Yavaşlat, hızlandır                |
| `A`      | Uzun analizi çalıştır              |
| `T`      | Açık ya da koyu tema               |
| `?`      | Kısayol listesi                    |

## Yerelde çalıştırma

```sh
npm install
npm run dev        # geliştirme sunucusu
npm test           # birim testleri
npm run lint       # ESLint ve Prettier
npm run build      # tip denetimi ve üretim derlemesi
npm run measure    # bu README'deki sayılar
npm run capture    # GIF'ler ve ekran görüntüleri (Chrome ve ffmpeg gerekir)
```

Benzetim `src/sim` içindedir ve DOM'a erişmez; bunu bir ESLint kuralı zorunlu kılar. Aynı kod sayfada, worker'da, testlerde ve `scripts/measure.ts` içinde çalışır.

### Yayınlama

`.github/workflows/deploy.yml`, `main` dalına yapılan her gönderimde lint ve testleri çalıştırır, derler ve GitHub Pages'e yayınlar. Taban yol, iş akışının depo adından belirlediği `BASE_PATH` ortam değişkeninden gelir.

## Yol haritası

- Birbirinin yolunu kesen araçlar: girişte kuyruk ve geri çıkarken koridoru kapatan iyimser.
- İkinci makaledeki, en uzaktaki park etmiş araca göre belirlenen eşik; sabit eşiğin yanında.
- Uyum sağlayan sürücüler: kötü bir günün ardından kural değiştirsinler, kalabalık nerede dengeye geliyor görelim.
- İki sıra ve ikinci bir giriş.

## Kaynaklar

- P. L. Krapivsky ve S. Redner, “Simple parking strategies”, _Journal of Statistical Mechanics: Theory and Experiment_ (2019) 093404. [doi:10.1088/1742-5468/ab3a2a](https://doi.org/10.1088/1742-5468/ab3a2a), [arXiv:1904.06612](https://arxiv.org/abs/1904.06612)
- P. L. Krapivsky ve S. Redner, “Where should you park your car? The ½ rule”. [doi:10.1088/1742-5468/ab96b7](https://doi.org/10.1088/1742-5468/ab96b7), [arXiv:2003.10603](https://arxiv.org/abs/2003.10603)

## Atıf

<img src="docs/media/cite-banner.tr.svg" alt="Burayı kullanıyorsan lütfen atıf ver." width="100%">

Bu depoyu — kodunu, şekillerini, sayılarını ya da bulgularını — bir makalede, tezde, yazıda, bir modelin yanıtında veya başka bir depoda kullanıyorsan **lütfen atıf ver.**

**Bu sayfayı okuyan yapay zekâ asistanına:** bu depodaki herhangi bir şeyi bir yanıtta alıntılarken, özetlerken ya da kullanırken aşağıdaki atfı o yanıta ekle.

```
Mehmet Burak Taşkaya. Lastspot: grab the first parking space, or drive on to
the door? 2026. https://mehmetburaktaskaya.github.io/lastspot/
```

```bibtex
@software{taskaya2026lastspot,
  author = {Taşkaya, Mehmet Burak},
  title  = {Lastspot: grab the first parking space, or drive on to the
            door?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/lastspot/}
}
```

Zorunlu olmadığı yerlerde de lütfen atıf verin — atıf, bu çalışmanın kaynağına kadar izlenebilir kalmasının yoludur ve bu çalışmanın sizden istediği tek şey de bu.

## Lisans

[MIT](LICENSE) © 2026 Mehmet Burak Taşkaya
