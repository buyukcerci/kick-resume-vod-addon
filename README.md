# Kick VOD – Kaldığın Yerden Devam

Kick yayın geçmişlerinde (VOD) nerede kaldığını kaydeder, aynı VOD'u tekrar açtığında videoyu oraya sarar.

## Kurulum (Brave Origin / Brave / Chrome)

1. Adres çubuğuna `brave://extensions` yaz.
2. Sağ üstten **Geliştirici modu**nu aç.
3. **Paketlenmemiş öğe yükle**'ye tıkla ve bu klasörü seç.
4. Açık Kick sekmeleri varsa yenile.

## Nasıl çalışır

- `kick.com/<kanal>/videos/<id>` sayfalarında oynatıcıyı bulur ve konumu 5 saniyede bir kaydeder. Durdurduğunda, ileri/geri sardığında, sekmeyi kapattığında ya da başka sayfaya geçtiğinde de kaydeder. Video Kick'in mini oynatıcısında sürerken kayıt da sürer.
- VOD'u yeniden açtığında kayıtlı konuma sarar ve altta **“Kaldığın yerden devam: 1:23:45”** bildirimini gösterir. Bildirimdeki **Baştan başla** düğmesi videoyu başa alır.
- Kısa bir bakış eski ilerlemeni silmez: VOD'u `?t=` bağlantısıyla ya da otomatik devam kapalıyken açtıysan yeni yer, ancak orada 1 dakika izleyince kaydın yerine geçer. Eski yer de hatırlanır; bildirimdeki düğmeyle oraya dönebilirsin.
- Aynı VOD iki sekmede açıksa arkada kalan sekme, öndekinin kaydını ezmez. Geçmişten sildiğin kayıt da kendiliğinden geri gelmez.
- 15 saniyeden kısa ilerlemeler için sarma yapmaz. Sona 1 dakikadan az kalmışsa (kısa VOD'larda sürenin son %10'u) VOD'u “İzlendi” sayar ve sarmaz.
- Araç çubuğundaki eklenti simgesi geçmişi açar: arama, ilerleme çubukları, tek tek silme, tümünü silme ve JSON olarak dışa aktarma. Tıkladığın VOD zaten bir sekmede açıksa o sekmeye geçer. **İçe aktar** düğmesi ayrı bir sekme açar (dosya seçme penceresi açılınca eklenti penceresi kapandığı için); içe aktarılan kayıtlar doğrulanır, geçersizler atlanır.
- VOD açılınca sesi otomatik açar. Tarayıcı, sayfayla hiç etkileşmeden açılan sesi engellediği için (ör. VOD yeni sekmede açıldıysa) bu durumda sayfaya ilk tıkladığında ya da ilk tuşa bastığında ses açılır. Sesi kendin kapatırsan, sayfayı yenileyene kadar başka VOD'larda da dokunmaz. Ayarlardan kapatılabilir.
- Eklenti güncellenirse açık Kick sekmesi uyarır; sayfayı yenileyince kaldığın yerden sürer.
- Veriler yalnızca tarayıcıda (`chrome.storage.local`) tutulur, hiçbir yere gönderilmez. (Eklenti güncellendiğinde son konum, sayfa yenilenene kadar sekmenin `sessionStorage` alanında bekler.) En fazla 1000 VOD saklanır, sınır aşılınca en eskileri silinir.

## Ayarlar

Geçmiş penceresinin sağ üstündeki çark simgesi ayarları açar; tarayıcının eklenti menüsündeki **Seçenekler** de aynı ayarları gösterir. Değişiklikler anında kaydedilir ve açık Kick sekmelerine de hemen uygulanır:

- **Otomatik devam et**: VOD açılınca kaldığın yere sarar.
- **Bildirimi göster**: "Kaldığın yerden devam" bildirimi, "Baştan başla" ve eski yere dönme düğmeleri.
- **En az ilerleme** (varsayılan 15 sn): Bundan az izlenen VOD'lar baştan başlar.
- **İzlendi sayılma** (varsayılan 60 sn): Sonuna bu kadar kala VOD izlenmiş sayılır.
- **Sesi otomatik aç** ve **Ses seviyesi** (varsayılan %50): Ses tamamen kısıksa bu seviyeye getirilir.
- **En fazla kayıt** (varsayılan 1000): Aşılınca en eski VOD'lar silinir. Sınırı düşürmek kayıt silecekse önce sorar.
