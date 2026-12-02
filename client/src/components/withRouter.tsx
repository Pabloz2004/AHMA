// Gives class components the router's navigate function, location and query string.
import type { ComponentType } from 'react';
import { useLocation, useNavigate, useSearchParams, type Location, type NavigateFunction } from 'react-router-dom';

export interface RouterProps {
  navigate: NavigateFunction;
  location: Location;
  searchParams: URLSearchParams;
}

export function withRouter<P extends object>(Component: ComponentType<P & RouterProps>) {
  return function WithRouter(props: P) {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    return <Component {...props} navigate={navigate} location={location} searchParams={searchParams} />;
  };
}
