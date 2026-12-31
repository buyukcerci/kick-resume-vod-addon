# Nasıl çalışır

[← README](../README.tr.md) · [Kurulum](../README.tr.md#kurulum) · **Nasıl çalışır** · [Geçmiş ve veriler](gecmis-ve-veriler.md) · [Ayarlar](ayarlar.md) · [English](en/how-it-works.md)

Eklenti `kick.com/<kanal>/videos/<id>` sayfalarında çalışır.

## Kaydetme

Konum 5 saniyede bir kaydedilir. Şu anlarda da kaydedilir:

- videoyu durdurduğunda
- ileri ya da geri sardığında
- sekmeyi kapattığında
- başka sayfaya geçtiğinde

Video Kick'in mini oynatıcısında sürerken kayıt da sürer.

## Kaldığın yere dönme

VOD'u yeniden açtığında video kayıtlı konuma sarılır ve altta **“Kaldığın yerden devam: 1:23:45”** bildirimi çıkar. Bildirimdeki **Baştan başla** düğmesi videoyu başa alır.

İki durumda sarma yapılmaz:

- **Çok az izlediysen:** ilerleme 15 saniyeden kısaysa.
- **Bitirdiysen:** sona 1 dakikadan az kaldıysa VOD “İzlendi” sayılır. Kısa VOD'larda bu sınır sürenin son %10'udur.

Bu süreleri [ayarlardan](ayarlar.md) değiştirebilirsin.

## Kısa bir bakış kaydını silmez

VOD'u `?t=` bağlantısıyla ya da otomatik devam kapalıyken açtıysan yeni yer, ancak orada 1 dakika izleyince kaydın yerine geçer. Eski yer de hatırlanır; bildirimdeki düğmeyle oraya dönebilirsin.

## Aynı VOD iki sekmede

Arkada kalan sekme, öndekinin kaydını ezmez. Geçmişten sildiğin kayıt da kendiliğinden geri gelmez.

## Ses

VOD açılınca ses otomatik açılır.

- **Ses hemen açılmazsa:** tarayıcı, sayfayla hiç etkileşmeden açılan sesi engeller (ör. VOD yeni sekmede açıldıysa). Sayfaya ilk tıkladığında ya da ilk tuşa bastığında ses açılır.
- **Sesi kendin kapatırsan:** eklenti, sayfayı yenileyene kadar başka VOD'larda da sese dokunmaz.

Bu özelliği [ayarlardan](ayarlar.md) kapatabilirsin.

## Eklenti güncellenince

Açık Kick sekmesi seni uyarır. Sayfayı yenileyince kaldığın yerden sürer.
