/** Halaman listing publik + utilitas berbagi yang dipakai Kit Bagikan dan halaman Kampanye. */
export function useListingPage() {
  const { api } = useApi()
  const toast = useToast()

  /** Aktifkan/nonaktifkan halaman listing; kembalikan URL-nya (null jika nonaktif). */
  async function setListingPage(campaignId: string, enabled: boolean): Promise<string | null> {
    const res = await api<{ listing_page_url: string | null }>(`/campaigns/${campaignId}/public-page`, {
      method: 'POST',
      body: { enabled },
    })
    return res.listing_page_url
  }

  async function copyText(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.show(message)
    } catch {
      prompt('Salin teks berikut:', text)
    }
  }

  /** Share Dialog Facebook: hanya menerima URL (Meta tidak mengizinkan teks bawaan); caption ditempel manual. */
  const facebookShareUrl = (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`

  return { setListingPage, copyText, facebookShareUrl }
}
