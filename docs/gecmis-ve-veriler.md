# Geçmiş ve veriler

[← README](../README.tr.md) · [Kurulum](../README.tr.md#kurulum) · [Nasıl çalışır](nasil-calisir.md) · **Geçmiş ve veriler** · [Ayarlar](ayarlar.md) · [English](en/history-and-data.md)

## Geçmiş penceresi

Araç çubuğundaki eklenti simgesine tıklayınca açılır. Burada:

- kanal ya da başlık arayabilir,
- ilerleme çubuklarından ne kadar izlediğini görebilir,
- kayıtları tek tek ya da topluca silebilirsin.

Bir VOD'a tıkladığında o VOD zaten bir sekmede açıksa o sekmeye geçilir.

## Dışa ve içe aktarma

- **Dışa aktar** geçmişini JSON dosyası olarak indirir.
- **İçe aktar** ayrı bir sekme açar, çünkü dosya seçme penceresi açılınca eklenti penceresi kapanır. Kayıtlar doğrulanır, geçersizler atlanır.

## Veriler nerede durur

Veriler yalnızca tarayıcıda (`chrome.storage.local`) tutulur, hiçbir yere gönderilmez. Eklenti güncellendiğinde son konum, sayfa yenilenene kadar sekmenin `sessionStorage` alanında bekler.

En fazla 1000 VOD saklanır, sınır aşılınca en eskileri silinir. Sınırı [ayarlardan](ayarlar.md) değiştirebilirsin.
