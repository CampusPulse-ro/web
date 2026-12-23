import { createContext, useContext } from 'react'

/**
 * Whether what asks is on show: false under another screen on the phone, and on the shelf. Some
 * reads say on Campus Virtual that the student has looked (a discussion's posts are read, an
 * assignment's detail is viewed), so they wait for it: a refresh must not make them for something
 * out of sight (#218).
 */
export const OnShowContext = createContext(true)
export const useOnShow = () => useContext(OnShowContext)
