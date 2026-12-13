import { brand } from "../shared/brand"

document.title = brand.copy.welcomeTitle
location.replace(`onboarding.html${location.search}${location.hash}`)
