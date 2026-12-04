let timer: ReturnType<typeof setTimeout> | undefined

export function useToast() {
  const toast = useState<{ message: string; type: 'ok' | 'error' } | null>('toast', () => null)

  function show(message: string, type: 'ok' | 'error' = 'ok') {
    toast.value = { message, type }
    clearTimeout(timer)
    timer = setTimeout(() => (toast.value = null), 4000)
  }

  return {
    toast,
    show,
    error: (e: unknown) => show(errorMessage(e), 'error'),
  }
}
