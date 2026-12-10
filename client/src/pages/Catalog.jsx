/* eslint-disable */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { apiConnector } from "../services/apiconnector";
import { categories } from "../services/apis";
import { getCatalogsPageData } from "../services/operations/pageAndComponentData";
import Course_Card from "../components/core/Catalog/Course_Card";
import CourseSlider from "../components/core/Catalog/CourseSlider";
import Error from "./Error";
import { catalogSegment } from "../utils/catalog";
import { useSelector } from "react-redux";
const Catalog = () => {
  const { loading } = useSelector((state) => state.profile);
  const { catalogName } = useParams();
  const [active, setActive] = useState(1);
  const [catalog, setCatalog] = useState(null);

  useEffect(() => {
    let active = true;

    async function loadCatalog() {
      let data;
      try {
        const response = await apiConnector("GET", categories.CATEGORIES_API);
        const category = response.data?.data?.find(
          (item) => catalogSegment(item.name) === catalogName,
        );
        if (category && active) {
          data = await getCatalogsPageData(category._id);
        }
      } catch {
        data = null;
      }
      if (active) {
        setCatalog({ name: catalogName, data: data ?? { success: false } });
      }
    }

    loadCatalog();
    return () => {
      active = false;
    };
  }, [catalogName]);

  const catalogPageData = catalog?.name === catalogName ? catalog.data : null;
  if (loading || !catalogPageData) {
    return (
      <div className="grid min-h-[calc(100vh-3.5rem)] place-items-center">
        <div className="spinner"></div>
      </div>
    );
  }
  if (!loading && !catalogPageData.success) {
    return <Error />;
  }
  const { selectedCategory, differentCategory, mostSellingCourses } = catalogPageData.data;
  const selectedCourses = active === 2
    ? [...selectedCategory.courses].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    : selectedCategory.courses;

  return (
    <div className=" text-white">
      <div className=" box-content bg-richblack-800 px-4">
        <div className="mx-auto flex min-h-[260px] max-w-maxContentTab flex-col justify-center gap-4 lg:max-w-maxContent ">
          <p className="text-sm text-richblack-300">
            {`Home / Catalog / `}
            <span className="text-yellow-25">
              {catalogPageData?.data?.selectedCategory?.name}
            </span>
          </p>
          <p className="text-3xl text-richblack-5">
            {catalogPageData?.data?.selectedCategory?.name}
          </p>
          <p className="max-w-[870px] text-richblack-200">
            {catalogPageData?.data?.selectedCategory?.description}
          </p>
        </div>
      </div>

      {/* section1 */}
      <div className=" mx-auto box-content w-full max-w-maxContentTab px-4 py-12 lg:max-w-maxContent">
        <div className="section_heading">Courses to get you started</div>
        <div className="my-4 flex border-b border-b-richblack-600 text-sm">
          <p
            className={`px-4 py-2 ${
              active === 1
                ? "border-b border-b-yellow-25 text-yellow-25"
                : "text-richblack-50"
            } cursor-pointer`}
            onClick={() => setActive(1)}
          >
            Most Popular
          </p>
          <p
            className={`px-4 py-2 ${
              active === 2
                ? "border-b border-b-yellow-25 text-yellow-25"
                : "text-richblack-50"
            } cursor-pointer`}
            onClick={() => setActive(2)}
          >
            New
          </p>
        </div>
        <div>
          {selectedCourses.length ? (
            <CourseSlider Courses={selectedCourses} />
          ) : (
            <p className="px-4 py-6 text-richblack-200">No published courses in this category yet.</p>
          )}
        </div>
      </div>

      {differentCategory?.courses?.length > 0 && (
        <div className="mx-auto box-content w-full max-w-maxContentTab px-4 py-12 lg:max-w-maxContent">
          <div className="section_heading">Top courses in {differentCategory.name}</div>
          <div className="py-8">
            <CourseSlider Courses={differentCategory.courses} />
          </div>
        </div>
      )}

      {/* section3 */}
      <div className=" mx-auto box-content w-full max-w-maxContentTab px-4 py-12 lg:max-w-maxContent">
        <div className="section_heading">Popular Courses</div>
        <div className="py-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {mostSellingCourses
              ?.slice(0, 4)
              .map((course, i) => (
                <Course_Card course={course} key={i} Height={"h-[400px]"} />
              ))}
          </div>
        </div>
      </div>
      {/* <Footer /> */}
    </div>
  );
};

export default Catalog;
